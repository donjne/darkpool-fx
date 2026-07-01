// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { FHE, euint64, euint32, euint8, ebool, externalEuint64 }
    from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig }
    from "@fhevm/solidity/config/ZamaConfig.sol";
import { IERC7984Min }
    from "./interfaces/IERC7984Min.sol";

/**
 * @title DarkPool
 * @notice Confidential FX dark pool for stablecoin remittance corridors.
 *
 * LP inventory and taker order sizes are encrypted on-chain with fhEVM.
 * Matching runs entirely over ciphertexts — no participant learns any other's
 * inventory or order size until after settlement.
 *
 * Flow:
 *   1. LP registers with a plaintext rate and an encrypted inventory gate.
 *   2. Taker submits an encrypted order amount.
 *   3. Anyone calls executeMatch — the matching loop runs over ciphertexts and
 *      emits an encrypted winner index that is marked publicly decryptable.
 *   4. Off-chain: relayer SDK decrypts the winner index via publicDecrypt.
 *   5. finalizeMatch is called with the cleartext winner index + KMS proof.
 *   6. settleOrder transfers cUSDT from the LP to the taker.
 *
 * Encrypted / plaintext boundary:
 *   - LP rate (uint32)      plaintext — posted publicly, LPs compete openly on price
 *   - LP inventory (euint64) encrypted — hides book depth from competitors
 *   - Order amount (euint64) encrypted — hidden from LPs and mempool before matching
 *   - Winner index (euint8)  encrypted during match, publicly revealed via 3-step flow
 *   - Settlement amount      encrypted in transit (ERC-7984 confidentialTransferFrom)
 */
contract DarkPool is ZamaEthereumConfig {
    // -------------------------------------------------------------------------
    // Constants
    // -------------------------------------------------------------------------

    uint8 public constant MAX_LPS = 5;

    // Sentinel: if public-decrypt returns this value, no LP was eligible.
    // Safe because MAX_LPS = 5, so valid indices are 0-4.
    uint8 private constant NO_WINNER = 255;

    // -------------------------------------------------------------------------
    // Types
    // -------------------------------------------------------------------------

    struct LP {
        address addr;
        uint32 rate;       // NGN per USDC, scaled ×100 (e.g. 154700 = 1547.00)
        euint64 inventory; // encrypted; used only as eligibility gate
        bool active;
    }

    enum OrderStatus { Pending, Matched, NoMatch, Settled }

    struct Order {
        address taker;
        euint64 encAmount;  // encrypted order size; reused as settlement amount
        uint256 matchBlock; // block at which executeMatch was called
        OrderStatus status;
        uint8 matchedLPIndex; // set in finalizeMatch; NO_WINNER until then
        address matchedLP;
        uint32 matchedRate;
        euint8 encWinnerIdx; // handle for the public-decrypt flow
    }

    // -------------------------------------------------------------------------
    // State
    // -------------------------------------------------------------------------

    IERC7984Min public immutable cUSDT;

    LP[MAX_LPS] public lps;
    uint8 public lpCount;
    mapping(address => uint8) private _lpIndex; // addr -> index+1 (0 = not registered)

    Order[] public orders;

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event LPRegistered(address indexed lp, uint32 rate, uint8 index);
    event LPInventoryUpdated(address indexed lp, uint8 index);
    event OrderSubmitted(uint256 indexed orderId, address indexed taker);
    event MatchPending(uint256 indexed orderId, bytes32 encWinnerIdxHandle);
    event MatchFinalized(uint256 indexed orderId, bool matched, uint8 lpIndex, uint32 rate);
    event OrderSettled(uint256 indexed orderId, address indexed lp, address indexed taker);

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error AlreadyRegistered();
    error PoolFull();
    error NotRegistered();
    error OrderNotPending();
    error OrderNotMatched();
    error OrderAlreadySettled();
    error NoMatchToSettle();
    error LPNotOperator(address lp);
    error InvalidWinnerIndex(uint8 idx);
    error AlreadyMatched();

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(address _cUSDT) {
        cUSDT = IERC7984Min(_cUSDT);
    }

    // -------------------------------------------------------------------------
    // LP management
    // -------------------------------------------------------------------------

    /**
     * @notice Register as a liquidity provider.
     * @param rate         Plaintext FX rate (NGN per USDC ×100).
     * @param encInventory Encrypted minimum inventory gate — if your inventory
     *                     is below a taker's order, you are skipped.
     * @param inputProof   ZK proof binding encInventory to this contract + caller.
     *
     * The LP must call cUSDT.setOperator(darkPoolAddress, expiry) BEFORE registering,
     * so that settleOrder can call confidentialTransferFrom on their behalf.
     */
    function registerLP(
        uint32 rate,
        externalEuint64 encInventory,
        bytes calldata inputProof
    ) external {
        if (_lpIndex[msg.sender] != 0) revert AlreadyRegistered();
        if (lpCount >= MAX_LPS) revert PoolFull();

        euint64 inv = FHE.fromExternal(encInventory, inputProof);

        // ACL: this contract must be able to compare inventory in executeMatch.
        FHE.allowThis(inv);

        uint8 idx = lpCount++;
        lps[idx] = LP({ addr: msg.sender, rate: rate, inventory: inv, active: true });
        _lpIndex[msg.sender] = idx + 1; // +1 so 0 means unregistered

        emit LPRegistered(msg.sender, rate, idx);
    }

    /**
     * @notice Update your encrypted inventory gate (e.g. after you replenish funds).
     */
    function updateInventory(
        externalEuint64 encInventory,
        bytes calldata inputProof
    ) external {
        uint8 idx = _requireLP(msg.sender);
        euint64 inv = FHE.fromExternal(encInventory, inputProof);
        FHE.allowThis(inv);
        lps[idx].inventory = inv;
        emit LPInventoryUpdated(msg.sender, idx);
    }

    // -------------------------------------------------------------------------
    // Taker order
    // -------------------------------------------------------------------------

    /**
     * @notice Submit a confidential order.
     * @param encAmount  Encrypted order size in cUSDT base units.
     * @param inputProof ZK proof binding encAmount to this contract + caller.
     * @return orderId   Index into the orders array.
     *
     * ACL after this call:
     *   - this contract holds persistent ACL on encAmount (for executeMatch + settleOrder)
     *   - taker holds persistent ACL on encAmount (for their own decrypt if needed)
     */
    function submitOrder(
        externalEuint64 encAmount,
        bytes calldata inputProof
    ) external returns (uint256 orderId) {
        euint64 amt = FHE.fromExternal(encAmount, inputProof);

        // Grant persistent ACL so executeMatch (a future tx) can read encAmount.
        FHE.allowThis(amt);
        // Grant taker ACL so they can decrypt their own order size.
        FHE.allow(amt, msg.sender);

        orderId = orders.length;
        orders.push(Order({
            taker: msg.sender,
            encAmount: amt,
            matchBlock: 0,
            status: OrderStatus.Pending,
            matchedLPIndex: NO_WINNER,
            matchedLP: address(0),
            matchedRate: 0,
            encWinnerIdx: euint8.wrap(bytes32(0)) // initialised in executeMatch
        }));

        emit OrderSubmitted(orderId, msg.sender);
    }

    // -------------------------------------------------------------------------
    // Matching
    // -------------------------------------------------------------------------

    /**
     * @notice Run the confidential matching loop for a pending order.
     *
     * The loop computes, for each LP:
     *   effective_rate = LP.rate       if LP.inventory >= order.encAmount
     *                  = uint32.max    otherwise (ineligible sentinel)
     * then selects the LP with the minimum effective rate.
     *
     * Winner index is stored encrypted and marked for public decryption.
     * Call finalizeMatch after off-chain publicDecrypt resolves the handle.
     */
    function executeMatch(uint256 orderId) external {
        Order storage order = orders[orderId];
        if (order.status != OrderStatus.Pending) revert OrderNotPending();
        // Prevent double-matching: encWinnerIdx is the zero handle until executeMatch runs.
        if (FHE.isInitialized(order.encWinnerIdx)) revert AlreadyMatched();

        uint8 n = lpCount; // plaintext bound — safe per anti-pattern #14c

        // Initialise with no-winner sentinel (255); updated only when a strictly
        // better eligible LP is found. If no LP is eligible, stays at 255.
        euint8 winnerIdx = FHE.asEuint8(NO_WINNER);
        euint32 bestEffRate = FHE.asEuint32(type(uint32).max);

        for (uint8 i = 0; i < n; i++) {
            LP storage lp = lps[i];
            if (!lp.active) continue;

            // Check eligibility: does this LP have enough inventory?
            ebool hasEnough = FHE.ge(lp.inventory, order.encAmount);

            // Eligible LPs get their real rate; ineligible ones get max sentinel.
            euint32 effRate = FHE.select(
                hasEnough,
                FHE.asEuint32(lp.rate),           // trivially encrypt the plaintext rate
                FHE.asEuint32(type(uint32).max)    // ineligible sentinel
            );

            // Is this LP strictly better than the current best?
            ebool isBetter = FHE.lt(effRate, bestEffRate);

            bestEffRate = FHE.select(isBetter, effRate, bestEffRate);
            // uint8(i) cast is required: loop variable is uint8 already, but
            // FHE.asEuint8 expects exactly uint8 (anti-pattern #26 type match).
            winnerIdx = FHE.select(isBetter, FHE.asEuint8(uint8(i)), winnerIdx);
        }

        // ACL: contract must read encWinnerIdx in finalizeMatch (a future tx).
        FHE.allowThis(winnerIdx);

        // Expose the winner index for the 3-step public-decrypt flow.
        // permanent and irreversible — only called on values intended to go public.
        FHE.makePubliclyDecryptable(winnerIdx);

        order.encWinnerIdx = winnerIdx;
        order.matchBlock = block.number;

        emit MatchPending(orderId, euint8.unwrap(winnerIdx));
    }

    // -------------------------------------------------------------------------
    // Finalisation (after off-chain publicDecrypt)
    // -------------------------------------------------------------------------

    /**
     * @notice Commit the decrypted winner index with its KMS proof.
     * @param orderId         The order to finalise.
     * @param clearWinnerIdx  Cleartext winner index from publicDecrypt.
     * @param decryptionProof KMS signatures from publicDecrypt response.
     *
     * If clearWinnerIdx == 255, no LP was eligible; order is marked NoMatch.
     * Otherwise, the order is marked Matched and the LP is granted ACL on the
     * order's encAmount so they can verify the trade size.
     *
     * checkSignatures verifies the KMS proof and reverts with InvalidKMSSignatures
     * if the cts order or cleartext does not match what was passed to publicDecrypt.
     */
    function finalizeMatch(
        uint256 orderId,
        uint8 clearWinnerIdx,
        bytes calldata decryptionProof
    ) external {
        Order storage order = orders[orderId];
        if (order.status != OrderStatus.Pending) revert OrderNotPending();

        // Verify the KMS proof: cts order must match what was marked decryptable.
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = euint8.unwrap(order.encWinnerIdx);
        FHE.checkSignatures(cts, abi.encode(clearWinnerIdx), decryptionProof);

        if (clearWinnerIdx == NO_WINNER) {
            order.status = OrderStatus.NoMatch;
            emit MatchFinalized(orderId, false, NO_WINNER, 0);
            return;
        }

        if (clearWinnerIdx >= lpCount) revert InvalidWinnerIndex(clearWinnerIdx);

        LP storage winner = lps[clearWinnerIdx];

        // Check the LP has authorised this contract as a cUSDT operator.
        // Surfacing this here gives a clear error instead of a cryptic revert inside the token.
        if (!cUSDT.isOperator(winner.addr, address(this))) {
            revert LPNotOperator(winner.addr);
        }

        order.matchedLPIndex = clearWinnerIdx;
        order.matchedLP = winner.addr;
        order.matchedRate = winner.rate;
        order.status = OrderStatus.Matched;

        // Grant the winning LP ACL on the order's encAmount so they can decrypt
        // the trade size for their own records.
        FHE.allow(order.encAmount, winner.addr);

        emit MatchFinalized(orderId, true, clearWinnerIdx, winner.rate);
    }

    // -------------------------------------------------------------------------
    // Settlement
    // -------------------------------------------------------------------------

    /**
     * @notice Transfer the order's encrypted amount from the matched LP to the taker.
     *
     * Uses the euint64 overload of confidentialTransferFrom so the amount stays
     * encrypted in transit — no cleartext amount hits the token contract.
     *
     * Settlement amount = order.encAmount (full fill; no partial fills in scope).
     * The handle already has allowThis from submitOrder, so the token can read it.
     */
    function settleOrder(uint256 orderId) external {
        Order storage order = orders[orderId];
        if (order.status == OrderStatus.Settled) revert OrderAlreadySettled();
        if (order.status != OrderStatus.Matched) revert OrderNotMatched();

        address lp = order.matchedLP;
        address taker = order.taker;

        // Guard checked in finalizeMatch, but re-check here in case the operator
        // grant expired between finalise and settle.
        if (!cUSDT.isOperator(lp, address(this))) revert LPNotOperator(lp);

        order.status = OrderStatus.Settled;

        // Grant ERC-7984 token contract transient ACL on the encrypted amount so it can
        // perform FHE operations on the handle during this transaction (cross-contract pattern).
        FHE.allowTransient(order.encAmount, address(cUSDT));

        // confidentialTransferFrom(from, to, euint64 amount) — euint64 overload;
        // settlement amount stays encrypted end-to-end.
        cUSDT.confidentialTransferFrom(lp, taker, order.encAmount);

        emit OrderSettled(orderId, lp, taker);
    }

    // -------------------------------------------------------------------------
    // View helpers
    // -------------------------------------------------------------------------

    /**
     * @notice Returns the encrypted order amount handle for a given order.
     * Only the taker (who has ACL from submitOrder) can decrypt it.
     */
    function getMatchedAmount(uint256 orderId) external view returns (euint64) {
        return orders[orderId].encAmount;
    }

    /**
     * @notice Returns plaintext order status fields.
     * Amounts and inventory are not exposed here (they stay encrypted).
     */
    function getOrderStatus(uint256 orderId)
        external
        view
        returns (
            bool matched,
            bool settled,
            uint8 matchedLPIndex,
            address matchedLP,
            uint32 matchedRate
        )
    {
        Order storage o = orders[orderId];
        matched = o.status == OrderStatus.Matched || o.status == OrderStatus.Settled;
        settled = o.status == OrderStatus.Settled;
        matchedLPIndex = o.matchedLPIndex;
        matchedLP = o.matchedLP;
        matchedRate = o.matchedRate;
    }

    /**
     * @notice Returns LP roster — addresses, rates, and active flags.
     * Inventory is not included (it stays encrypted).
     */
    function getLPs()
        external
        view
        returns (
            address[] memory addrs,
            uint32[] memory rates,
            bool[] memory active
        )
    {
        uint8 n = lpCount;
        addrs = new address[](n);
        rates = new uint32[](n);
        active = new bool[](n);
        for (uint8 i = 0; i < n; i++) {
            addrs[i] = lps[i].addr;
            rates[i] = lps[i].rate;
            active[i] = lps[i].active;
        }
    }

    /**
     * @notice Total number of orders submitted.
     */
    function orderCount() external view returns (uint256) {
        return orders.length;
    }

    // -------------------------------------------------------------------------
    // Internal helpers
    // -------------------------------------------------------------------------

    function _requireLP(address addr) internal view returns (uint8 idx) {
        uint8 stored = _lpIndex[addr];
        if (stored == 0) revert NotRegistered();
        idx = stored - 1;
    }
}

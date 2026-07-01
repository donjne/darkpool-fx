/**
 * End-to-end smoke test on Sepolia.
 * Registers one LP, submits one order, matches, finalises, settles.
 * Records all tx hashes for gate 3 verification.
 *
 * Usage:
 *   NODE_OPTIONS="--require ./scripts/fetch-patch.cjs" \
 *   npx hardhat run scripts/e2e-smoke.ts --network sepolia
 *
 * The --require flag patches globalThis.fetch before the relayer-SDK IIFE runs,
 * working around a WSL2/undici issue where undici times out on Cloudflare IPs
 * while the Node.js https module connects fine.
 */
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import * as dotenv from "dotenv";
dotenv.config();

const DARKPOOL = process.env.DARKPOOL_ADDRESS!;
const CUSDT    = process.env.CUSDT_ADDRESS!;

// Minimal ABIs for the scripts — full typechain types not needed here.
const CUSDT_ABI = [
    "function setOperator(address operator, uint48 until) external",
    "function isOperator(address holder, address spender) external view returns (bool)",
    // Underlying mint: publicly accessible on mock tokens
    "function mint(address to, uint256 amount) external",
    // ERC-20 approve for shielding
    "function approve(address spender, uint256 amount) external returns (bool)",
];

// cUSDT ERC-7984 wrapper ABI (shield + transfer)
const WRAPPER_ABI = [
    "function setOperator(address operator, uint48 until) external",
    "function isOperator(address holder, address spender) external view returns (bool)",
    "function confidentialTransferFrom(address from, address to, uint256 amount) external returns (uint256)",
];

const DARKPOOL_ABI = [
    // externalEuint64 is a bytes32 UDVT in the ABI
    "function registerLP(uint32 rate, bytes32 encInventory, bytes inputProof) external",
    "function getLPs() external view returns (address[] addrs, uint32[] rates, bool[] active)",
    "function lpCount() external view returns (uint8)",
    "function submitOrder(bytes32 encAmount, bytes inputProof) external returns (uint256 orderId)",
    "function executeMatch(uint256 orderId) external",
    "function finalizeMatch(uint256 orderId, uint8 clearWinnerIdx, bytes decryptionProof) external",
    "function settleOrder(uint256 orderId) external",
    "function getOrderStatus(uint256 orderId) external view returns (bool matched, bool settled, uint8 matchedLPIndex, address matchedLP, uint32 matchedRate)",
    "function orders(uint256) external view returns (address taker, bytes32 encAmount, uint256 matchBlock, uint8 status, uint8 matchedLPIndex, address matchedLP, uint32 matchedRate, bytes32 encWinnerIdx)",
    "event OrderSubmitted(uint256 indexed orderId, address indexed taker)",
    "event MatchPending(uint256 indexed orderId, bytes32 encWinnerIdxHandle)",
    "event MatchFinalized(uint256 indexed orderId, bool matched, uint8 lpIndex, uint32 rate)",
    "event OrderSettled(uint256 indexed orderId, address indexed lp, address indexed taker)",
];

function log(label: string, txHash: string) {
    console.log(`  ${label}: https://sepolia.etherscan.io/tx/${txHash}`);
}

async function main() {
    await fhevm.initializeCLIApi();

    const [deployer] = await ethers.getSigners();
    console.log("\n=== DarkPool Sepolia E2E Smoke Test ===");
    console.log("Wallet:", deployer.address);
    console.log("DarkPool:", DARKPOOL);
    console.log("cUSDT:", CUSDT);

    const dp = new ethers.Contract(DARKPOOL, DARKPOOL_ABI, deployer);
    const wrapper = new ethers.Contract(CUSDT, [...CUSDT_ABI, ...WRAPPER_ABI], deployer);

    // ── 1. Ensure LP has operator grant ──────────────────────────────────────
    const expiry = Math.floor(Date.now() / 1000) + 7 * 24 * 3600; // 7 days
    const isOp = await wrapper.isOperator(deployer.address, DARKPOOL);
    if (!isOp) {
        console.log("\n[1] setOperator on cUSDT wrapper...");
        const tx = await wrapper.setOperator(DARKPOOL, expiry);
        await tx.wait();
        log("setOperator", tx.hash);
    } else {
        console.log("\n[1] Operator already set, skipping.");
    }

    // ── 2. Register LP ────────────────────────────────────────────────────────
    const { addrs: lpAddrs } = await dp.getLPs();
    const alreadyLP = lpAddrs.map((a: string) => a.toLowerCase()).includes(deployer.address.toLowerCase());
    if (alreadyLP) {
        console.log("\n[2] Already registered as LP, skipping registerLP.");
    } else {
        console.log("\n[2] Registering LP (rate=154500, inventory=50_000)...");
        const invInput = fhevm.createEncryptedInput(DARKPOOL, deployer.address);
        invInput.add64(50_000n);
        const invEnc = await invInput.encrypt();

        const regTx = await dp.registerLP(
            154500,
            invEnc.handles[0],
            invEnc.inputProof
        );
        await regTx.wait();
        log("registerLP", regTx.hash);
    }

    // ── 3. Submit order ───────────────────────────────────────────────────────
    console.log("\n[3] Submitting encrypted order (amount=10_000)...");
    const orderInput = fhevm.createEncryptedInput(DARKPOOL, deployer.address);
    orderInput.add64(10_000n);
    const orderEnc = await orderInput.encrypt();

    const orderTx = await dp.submitOrder(orderEnc.handles[0], orderEnc.inputProof);
    const orderReceipt = await orderTx.wait();
    log("submitOrder", orderTx.hash);

    // Extract orderId from event
    const iface = new ethers.Interface(DARKPOOL_ABI);
    const submittedLog = orderReceipt!.logs.find(
        (l: any) => { try { return iface.parseLog(l)?.name === "OrderSubmitted"; } catch { return false; } }
    );
    const orderId: bigint = iface.parseLog(submittedLog as any)!.args.orderId;
    console.log("  orderId:", orderId.toString());

    // ── 4. Execute match ──────────────────────────────────────────────────────
    console.log("\n[4] executeMatch...");
    const matchTx = await dp.executeMatch(orderId);
    await matchTx.wait();
    log("executeMatch", matchTx.hash);

    // ── 5. Public decrypt winner ──────────────────────────────────────────────
    console.log("\n[5] Fetching encWinnerIdx handle and running publicDecrypt...");
    const order = await dp.orders(orderId);
    const handle = order.encWinnerIdx as string;
    console.log("  handle:", handle);

    const results = await fhevm.publicDecrypt([handle]);
    const clearIdx = Number(results.clearValues[handle as `0x${string}`]);
    const { decryptionProof } = results;
    console.log("  clearWinnerIdx:", clearIdx, clearIdx === 255 ? "(NO_MATCH)" : `(LP index ${clearIdx})`);

    // ── 6. Finalize ───────────────────────────────────────────────────────────
    console.log("\n[6] finalizeMatch...");
    const finTx = await dp.finalizeMatch(orderId, clearIdx, decryptionProof);
    const finReceipt = await finTx.wait();
    log("finalizeMatch", finTx.hash);

    const status = await dp.getOrderStatus(orderId);
    console.log("  matched:", status.matched, "| matchedLP:", status.matchedLP, "| rate:", status.matchedRate.toString());

    if (!status.matched) {
        console.log("\n  ⚑ Order not matched (no eligible LP or sentinel). Smoke test complete.");
        return;
    }

    // ── 7. Settle ─────────────────────────────────────────────────────────────
    console.log("\n[7] settleOrder...");
    const settleTx = await dp.settleOrder(orderId);
    await settleTx.wait();
    log("settleOrder", settleTx.hash);

    const finalStatus = await dp.getOrderStatus(orderId);
    console.log("  settled:", finalStatus.settled);

    console.log("\n=== Smoke test PASSED ===\n");
}

main().catch((e) => { console.error(e); process.exit(1); });

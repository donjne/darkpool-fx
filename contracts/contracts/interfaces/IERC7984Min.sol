// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { euint64, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";

// Minimal ERC-7984 interface used by DarkPool.
// Full interface: openzeppelin/confidential-contracts/token/ERC7984/IERC7984.sol
interface IERC7984Min {
    /**
     * @notice Transfer `amount` from `from` to `to` using an already-encrypted handle.
     * Caller must be an authorised operator for `from` (see setOperator).
     * Returns the transferred amount handle (same value as `amount`).
     */
    function confidentialTransferFrom(
        address from,
        address to,
        euint64 amount
    ) external returns (euint64 transferred);

    /**
     * @notice Grant `operator` permission to call confidentialTransferFrom on behalf
     * of msg.sender until `until` (unix timestamp). Pass 0 to revoke.
     */
    function setOperator(address operator, uint48 until) external;

    /**
     * @notice Returns true if `spender` is authorised to act for `holder`
     * (i.e. block.timestamp <= until, or holder == spender).
     */
    function isOperator(address holder, address spender) external view returns (bool);
}

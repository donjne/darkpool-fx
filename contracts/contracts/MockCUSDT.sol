// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { euint64 } from "@fhevm/solidity/lib/FHE.sol";

/**
 * @notice Test-only mock for the cUSDT ERC-7984 token.
 * Implements the three functions DarkPool calls, with simplified logic.
 * NOT a real token; only used in the Hardhat mock test suite.
 */
contract MockCUSDT {
    mapping(address => mapping(address => uint48)) private _operators;

    struct Transfer {
        address from;
        address to;
    }
    Transfer public lastTransfer;

    event OperatorSet(address indexed holder, address indexed operator, uint48 until);
    event TransferExecuted(address indexed from, address indexed to);

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
        emit OperatorSet(msg.sender, operator, until);
    }

    function isOperator(address holder, address spender) external view returns (bool) {
        if (holder == spender) return true;
        return block.timestamp <= _operators[holder][spender];
    }

    /**
     * @notice euint64 overload — accepts an already-encrypted handle.
     * In the mock, we simply record from/to and return the same handle.
     */
    function confidentialTransferFrom(
        address from,
        address to,
        euint64 /* amount */
    ) external returns (euint64 transferred) {
        lastTransfer = Transfer({ from: from, to: to });
        emit TransferExecuted(from, to);
        // Return zero handle — the mock test only checks from/to, not the amount handle.
        return euint64.wrap(bytes32(0));
    }
}

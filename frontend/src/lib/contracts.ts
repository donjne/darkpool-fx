import { parseAbi } from "viem";

export const DARKPOOL_ADDRESS = process.env.NEXT_PUBLIC_DARKPOOL_ADDRESS as `0x${string}`;
export const CUSDT_ADDRESS    = process.env.NEXT_PUBLIC_CUSDT_ADDRESS as `0x${string}`;
export const CHAIN_ID         = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 11155111);

// externalEuint64 is bytes32 in the ABI; euint64 is also bytes32.
export const DARKPOOL_ABI = parseAbi([
    "function registerLP(uint32 rate, bytes32 encInventory, bytes inputProof) external",
    "function updateInventory(bytes32 encInventory, bytes inputProof) external",
    "function submitOrder(bytes32 encAmount, bytes inputProof) external returns (uint256 orderId)",
    "function executeMatch(uint256 orderId) external",
    "function finalizeMatch(uint256 orderId, uint8 clearWinnerIdx, bytes decryptionProof) external",
    "function settleOrder(uint256 orderId) external",
    "function getOrderStatus(uint256 orderId) external view returns (bool matched, bool settled, uint8 matchedLPIndex, address matchedLP, uint32 matchedRate)",
    "function getLPs() external view returns (address[] addrs, uint32[] rates, bool[] active)",
    "function orders(uint256) external view returns (address taker, bytes32 encAmount, uint256 matchBlock, uint8 status, uint8 matchedLPIndex, address matchedLP, uint32 matchedRate, bytes32 encWinnerIdx)",
    "function lpCount() external view returns (uint8)",
    "function orderCount() external view returns (uint256)",
    "event OrderSubmitted(uint256 indexed orderId, address indexed taker)",
    "event MatchPending(uint256 indexed orderId, bytes32 encWinnerIdxHandle)",
    "event MatchFinalized(uint256 indexed orderId, bool matched, uint8 lpIndex, uint32 rate)",
    "event OrderSettled(uint256 indexed orderId, address indexed lp, address indexed taker)",
]);

export const CUSDT_ABI = parseAbi([
    "function setOperator(address operator, uint48 until) external",
    "function isOperator(address holder, address spender) external view returns (bool)",
    "function wrap(address to, uint256 amount) external returns (uint256)",
    "function underlying() external view returns (address)",
    "function name() external view returns (string)",
]);

export const UNDERLYING_ABI = parseAbi([
    "function mint(address to, uint256 amount) external",
    "function approve(address spender, uint256 amount) external returns (bool)",
    "function balanceOf(address) external view returns (uint256)",
    "function allowance(address owner, address spender) external view returns (uint256)",
]);

// Rate is stored as uint32 scaled ×100 (e.g. 154500 = 1545.00).
export const formatRate = (rate: number | bigint) =>
    (Number(rate) / 100).toFixed(2);

export const parseRate = (display: string) =>
    Math.round(parseFloat(display) * 100);

// LP index 255 is the no-winner sentinel.
export const NO_WINNER = 255;

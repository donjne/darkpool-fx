# Zarks: An Encrypted FX Dark Pool

A confidential FX matching engine for stablecoin remittance corridors built on [Zama fhEVM v0.11](https://docs.zama.org/protocol). Order sizes and LP inventory stay encrypted onchain throughout the entire lifecycle, from submission through matching and settlement.

## Demo

[![Zarks demo video](https://img.youtube.com/vi/-GlZ3zBWgDY/maxresdefault.jpg)](https://youtu.be/-GlZ3zBWgDY)

## What it does

Zarks lets liquidity providers and takers exchange USDC for NGN-pegged stablecoins without revealing their position sizes to each other or to the mempool.

- **LP inventory** is stored as an encrypted `euint64` ciphertext onchain. Competitors cannot read your book depth.
- **Order size** is encrypted client-side by the Zama SDK before the transaction is broadcast. It never appears in plaintext anywhere on the ledger.
- **Matching** runs entirely over ciphertexts via the fhEVM coprocessor, no participant learns whether an LP's inventory covered an order until after settlement.
- **Settlement** calls `confidentialTransferFrom` on a real ERC-7984 confidential ERC-20 token (cUSDT on Sepolia). The transfer amount is never revealed onchain.

## How it works

```
 LP                           Contract                       Taker
  │                               │                              │
  │── registerLP(rate, enc_inv)──►│                              │
  │   (inventory is euint64)      │                              │
  │                               │◄── submitOrder(enc_amount) ──│
  │                               │    (amount is euint64)       │
  │                               │                              │
  │                          executeMatch()                      │
  │                    (FHE comparison loop over                 │
  │                     all LP inventories vs                    │
  │                     order amount,  ciphertexts               │
  │                     throughout)                              │
  │                               │                              │
  │                    encWinnerIdx marked                       │
  │                    publicly decryptable                      │
  │                               │                              │
  │              ┌── Off-chain: publicDecrypt(encWinnerIdx) ──┐  │
  │              │   (Zama KMS decrypts, returns proof)       │  │
  │              └──────────────────────────────────────────► │  │
  │                               │                              │
  │                   finalizeMatch(orderId, winnerIdx, proof)   │
  │                   (verifies KMS proof onchain)               │
  │                               │                              │
  │                   settleOrder(orderId)                       │
  │                   (confidentialTransferFrom LP → taker)      │
```

### Six-step flow in detail

| Step | Actor | What happens |
|------|-------|-------------|
| 1 | LP | Calls `registerLP(rate, encHandle, inputProof)`. Rate is plaintext (LPs compete openly on price). Inventory cap is `euint64` — hidden from all other participants. |
| 2 | Taker | Encrypts order size client-side via the Zama SDK, calls `submitOrder(encHandle, inputProof)`. Amount never touches the mempool in plaintext. |
| 3 | Anyone | Calls `executeMatch(orderId)`. The coprocessor evaluates `FHE.le(orderAmount, lpInventory)` for each LP in order of best rate, selects the first eligible LP, stores an encrypted winner index, and calls `FHE.makePubliclyDecryptable`. |
| 4 | Frontend | Calls `instance.publicDecrypt([encWinnerHandle])` against the Zama relayer. Returns `{ clearValues, decryptionProof }`. |
| 5 | Anyone | Calls `finalizeMatch(orderId, clearWinnerIdx, cts, proof)`. The contract runs `FHE.checkSignatures` to verify the KMS proof onchain before accepting the result. |
| 6 | Anyone | Calls `settleOrder(orderId)`. Pulls the matched LP's `euint64` inventory, calls `confidentialTransferFrom(lp, taker, encAmount)` on the cUSDT token (ERC-7984). |

If no LP's inventory covers the order, the winner index decrypts to `255` (sentinel), `finalizeMatch` records `NoMatch`, and nothing is transferred.

## Architecture

```
zarks/
├── contracts/                 Hardhat + Solidity
│   ├── contracts/
│   │   ├── DarkPool.sol       Core matching engine (fhEVM v0.11)
│   │   ├── MockCUSDT.sol      ERC-7984 confidential token for local tests
│   │   └── interfaces/
│   │       └── IERC7984Min.sol  Minimal confidential-transfer interface
│   ├── scripts/
│   │   ├── deploy.ts          Deploys DarkPool to Sepolia
│   │   └── e2e-smoke.ts       End-to-end smoke test against live Sepolia contract
│   └── test/
│       └── DarkPool.test.ts   13 unit tests (all passing)
│
└── frontend/                  Next.js 15 App Router
    ├── src/app/
    │   ├── page.tsx           Landing page (no wallet required)
    │   ├── (app)/
    │   │   ├── layout.tsx     Auth guard — redirects to / if disconnected
    │   │   ├── trade/         /trade — pool dashboard + path cards
    │   │   ├── lp/            /lp    — LP registration stepper
    │   │   └── order/         /order — order submission + decryption flow
    │   └── globals.css        Design tokens, glass utilities, modal, stepper
    ├── src/components/
    │   ├── AppNav.tsx         Sticky glass nav (logo + wallet control)
    │   ├── LPPanel.tsx        3-step LP registration (authorise → set terms → active)
    │   ├── OrderPanel.tsx     Order flow with real-time FHE decryption modal
    │   └── PoolView.tsx       Live pool state (LP roster + order book)
    └── src/lib/
        ├── contracts.ts       ABI + deployed addresses + formatRate/parseRate
        ├── fhevm.ts           useFhevmInstance hook (Zama SDK singleton)
        └── wagmi.ts           RainbowKit + Wagmi config (Sepolia)
```

## Tech stack

| Layer | Technology |
|-------|-----------|
| Smart contracts | Solidity `^0.8.28`, fhEVM `cancun` EVM target |
| FHE library | `@fhevm/solidity@0.11.1` — `FHE.*`, `ZamaEthereumConfig` |
| Confidential token | `@openzeppelin/confidential-contracts@0.4.0` (ERC-7984) |
| Contract toolchain | Hardhat 2, `@fhevm/hardhat-plugin@0.4.2`, TypeChain ethers-v6 |
| Frontend framework | Next.js 15 (App Router), React 19, TypeScript |
| Web3 | Wagmi v2, Viem, RainbowKit |
| FHE SDK (browser) | `@zama-fhe/relayer-sdk@0.4.1` `/web` sub-path |
| Styling | Tailwind CSS v3, Fraunces + Geist fonts |
| Network | Sepolia testnet (chain ID 11155111) |

## Deployed contracts (Sepolia)

| Contract | Address |
|----------|---------|
| DarkPool | [`0x195Ab2f6E5A08e699865fc5e1BC7D9dcfbBed47D`](https://sepolia.etherscan.io/address/0x195Ab2f6E5A08e699865fc5e1BC7D9dcfbBed47D) |
| cUSDT (ERC-7984) | [`0x4E7B06D78965594eB5EF5414c357ca21E1554491`](https://sepolia.etherscan.io/address/0x4E7B06D78965594eB5EF5414c357ca21E1554491) |
| Underlying USDT | [`0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0`](https://sepolia.etherscan.io/address/0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0) |

## Prerequisites

- Node.js ≥ 18 (Node 22+ recommended for the frontend WASM SDK)
- npm ≥ 9
- A funded Sepolia wallet (for deploying or running the LP/order flows)
- An [Alchemy](https://alchemy.com) API key (Sepolia RPC)
- An [Etherscan](https://etherscan.io) API key (contract verification, optional)

## Getting started

### 1. Clone

```bash
git clone https://github.com/replicolabs/zarks.git
cd zarks
```

### 2. Contracts

```bash
cd contracts
npm install
cp .env.example .env
# Fill in PRIVATE_KEY, RPC_URL, ETHERSCAN_API_KEY in .env
```

**Run the test suite (local fhEVM mock, no Sepolia required):**

```bash
npm test
# 13 passing
```

**Deploy to Sepolia:**

```bash
npm run deploy:sepolia
# Outputs: DarkPool deployed to 0x...
# Update DARKPOOL_ADDRESS in .env and in frontend/.env.local
```

**Verify on Etherscan (optional):**

```bash
npx hardhat verify --network sepolia <DARKPOOL_ADDRESS> <CUSDT_ADDRESS>
```

**Run the end-to-end smoke test against live Sepolia:**

```bash
npx hardhat run scripts/e2e-smoke.ts --network sepolia
```

### 3. Frontend

```bash
cd ../frontend
npm install
cp .env.example .env.local   # if an .env.example exists, or create .env.local manually
# Fill in the variables listed below
```

**`.env.local` variables:**

```env
NEXT_PUBLIC_ALCHEMY_KEY=your_alchemy_api_key
NEXT_PUBLIC_DARKPOOL_ADDRESS=0x195Ab2f6E5A08e699865fc5e1BC7D9dcfbBed47D
NEXT_PUBLIC_CUSDT_ADDRESS=0x4E7B06D78965594eB5EF5414c357ca21E1554491
NEXT_PUBLIC_UNDERLYING_ADDRESS=0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0
NEXT_PUBLIC_CHAIN_ID=11155111
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=your_walletconnect_project_id
```

`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is optional — without it only injected wallets (MetaMask) work, which is sufficient for a demo.

**Start the dev server:**

```bash
npm run dev
# Opens on http://localhost:3000
```

> **WSL2 note:** The Zama relayer SDK bundles a large WASM file. The dev script already sets `NODE_OPTIONS='--max-old-space-size=4096'` to prevent OOM crashes on WSL2. If you see a heap error, increase this value.

## Contract reference

### `DarkPool.sol`

#### State

| Name | Type | Visibility | Description |
|------|------|-----------|-------------|
| `MAX_LPS` | `uint8 = 5` | public | Maximum registered LPs |
| `orderCount` | `uint256` | public | Total orders submitted |
| `lps` | `LP[5]` | internal | LP registry |
| `orders` | `mapping(uint256 => Order)` | internal | Order storage |

#### Key functions

| Function | Access | Description |
|----------|--------|-------------|
| `registerLP(rate, encHandle, inputProof)` | External | Register as LP with a public rate and encrypted inventory cap. One registration per address. |
| `updateInventory(encHandle, inputProof)` | External (LP only) | Re-encrypt and update an existing LP's inventory cap. |
| `submitOrder(encHandle, inputProof)` | External | Submit an encrypted order. Stores `euint64` amount, emits `OrderSubmitted`. |
| `executeMatch(orderId)` | External | FHE comparison loop — finds the best-rate LP whose encrypted inventory ≥ order amount. Marks winner handle publicly decryptable. |
| `finalizeMatch(orderId, winnerIdx, cts, proof)` | External | Verifies the KMS decryption proof onchain, records matched LP and rate or `NoMatch`. |
| `settleOrder(orderId)` | External | Calls `confidentialTransferFrom` to move cUSDT from LP to taker. |
| `getOrderStatus(orderId)` | View | Returns `(matched, settled, status, matchedLP, matchedRate)`. |
| `getLPs()` | View | Returns `(addrs[], rates[], active[])`. |

#### Events

| Event | When |
|-------|------|
| `LPRegistered(lp, rate, index)` | LP registered |
| `LPInventoryUpdated(lp, index)` | LP updated inventory |
| `OrderSubmitted(orderId, taker)` | Order placed |
| `MatchPending(orderId, encWinnerIdxHandle)` | `executeMatch` completed, awaiting decryption |
| `MatchFinalized(orderId, matched, lpIndex, rate)` | `finalizeMatch` accepted proof |
| `OrderSettled(orderId, lp, taker)` | Settlement complete |

#### Custom errors

| Error | Reason |
|-------|--------|
| `AlreadyRegistered()` | Address already in LP registry |
| `PoolFull()` | All 5 LP slots occupied |
| `NotRegistered()` | Caller is not a registered LP |
| `OrderNotPending / OrderNotMatched / OrderAlreadySettled / NoMatchToSettle` | Wrong order state for the called function |
| `LPNotOperator(lp)` | LP has not granted cUSDT operator permission to DarkPool |
| `InvalidWinnerIndex(idx)` | Finalize called with an index ≥ MAX_LPS |
| `AlreadyMatched()` | `executeMatch` called on an already-matched order |

## Frontend routes

| Route | Description |
|-------|-------------|
| `/` | Landing page — product overview, "How it works" modal, Launch App CTA |
| `/trade` | Pool dashboard — live stats, path cards, pool state (LP roster + order book) |
| `/lp` | LP desk — 3-step stepper: authorise cUSDT operator → set rate + inventory → active |
| `/order` | Order flow — encrypt amount → submit → match → decrypt winner → finalize → settle |

All routes under `(app)` share a layout that redirects unauthenticated users to `/`.

## Deploying the frontend

The frontend is a standard Next.js app. Vercel is recommended.

```bash
cd frontend
npx vercel --prod
```

Set the six `NEXT_PUBLIC_*` environment variables in the Vercel dashboard (Project → Settings → Environment Variables). The `build` script in `package.json` already includes `--max-old-space-size=4096` so Vercel's build container handles the WASM bundle without a memory error.

The `next.config.mjs` sets the required COOP/COEP headers on every response:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

These are required for `SharedArrayBuffer`, which the Zama fhEVM WASM SDK uses for client-side encryption. `credentialless` (rather than `require-corp`) is used to avoid blocking RainbowKit's WalletConnect iframe.

## Security notes

- No plaintext amount ever leaves the client or appears in the mempool.
- The winner index is encrypted by the coprocessor and only decrypted by the Zama KMS with a verifiable proof.
- The onchain `FHE.checkSignatures` call in `finalizeMatch` rejects any finalization that was not produced by the KMS, the contract cannot be finalized with a fabricated winner.
- LP inventory is never decrypted onchain. It is only used as an encrypted gate (`FHE.le`) during matching.
- Settlement uses `confidentialTransferFrom` so the transferred amount is never revealed onchain.

## License

MIT — see [LICENSE](./LICENSE).

import { expect } from "chai";
import { ethers } from "hardhat";
import { fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { DarkPool } from "../typechain-types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function encryptU64(
    value: bigint,
    contractAddr: string,
    userAddr: string
): Promise<{ handle: string; inputProof: string }> {
    const input = fhevm.createEncryptedInput(contractAddr, userAddr);
    input.add64(value);
    const enc = await input.encrypt();
    return { handle: enc.handles[0] as string, inputProof: enc.inputProof as string };
}

/**
 * Run the full public-decrypt + finalizeMatch cycle for an order.
 * fhevm.publicDecrypt returns both clearValues and decryptionProof —
 * the proof is required by FHE.checkSignatures even in mock mode.
 */
async function publicDecryptAndFinalize(
    darkPool: DarkPool,
    orderId: bigint
): Promise<{ clearWinnerIdx: number; matched: boolean }> {
    const order = await darkPool.orders(orderId);
    const handle = order.encWinnerIdx as string;

    // publicDecrypt([handle]) returns { clearValues, abiEncodedClearValues, decryptionProof }
    const results = await fhevm.publicDecrypt([handle]);
    const clearIdx = Number(results.clearValues[handle as `0x${string}`]);
    const { decryptionProof } = results;

    const tx = await darkPool.finalizeMatch(orderId, clearIdx, decryptionProof);
    await tx.wait();

    const status = await darkPool.getOrderStatus(orderId);
    return { clearWinnerIdx: clearIdx, matched: status.matched };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("DarkPool", function () {
    this.timeout(120_000);

    let darkPool: DarkPool;
    let darkPoolAddr: string;
    let mockCUSDT: any;
    let mockCUSDTAddr: string;

    let deployer: any;
    let lp0: any; // rate 154700 (1547.00), inventory 100_000
    let lp1: any; // rate 154500 (1545.00), inventory  50_000 — best rate
    let lp2: any; // rate 154900 (1549.00), inventory 200_000
    let taker: any;

    before(async function () {
        [deployer, lp0, lp1, lp2, taker] = await ethers.getSigners();

        const MockFactory = await ethers.getContractFactory("MockCUSDT");
        mockCUSDT = await MockFactory.deploy();
        await mockCUSDT.waitForDeployment();
        mockCUSDTAddr = await mockCUSDT.getAddress();

        const DPFactory = await ethers.getContractFactory("DarkPool");
        darkPool = (await DPFactory.deploy(mockCUSDTAddr)) as DarkPool;
        await darkPool.waitForDeployment();
        darkPoolAddr = await darkPool.getAddress();
    });

    // ─── LP registration ─────────────────────────────────────────────────────

    describe("registerLP", function () {
        it("registers three LPs with distinct rates", async function () {
            const inv0 = await encryptU64(100_000n, darkPoolAddr, lp0.address);
            await mockCUSDT.connect(lp0).setOperator(darkPoolAddr, BigInt(Math.floor(Date.now() / 1000) + 86400));
            await darkPool.connect(lp0).registerLP(154700, inv0.handle, inv0.inputProof);

            const inv1 = await encryptU64(50_000n, darkPoolAddr, lp1.address);
            await mockCUSDT.connect(lp1).setOperator(darkPoolAddr, BigInt(Math.floor(Date.now() / 1000) + 86400));
            await darkPool.connect(lp1).registerLP(154500, inv1.handle, inv1.inputProof);

            const inv2 = await encryptU64(200_000n, darkPoolAddr, lp2.address);
            await mockCUSDT.connect(lp2).setOperator(darkPoolAddr, BigInt(Math.floor(Date.now() / 1000) + 86400));
            await darkPool.connect(lp2).registerLP(154900, inv2.handle, inv2.inputProof);

            const { addrs, rates } = await darkPool.getLPs();
            expect(addrs[0]).to.equal(lp0.address);
            expect(rates[0]).to.equal(154700n);
            expect(addrs[1]).to.equal(lp1.address);
            expect(rates[1]).to.equal(154500n);
            expect(addrs[2]).to.equal(lp2.address);
            expect(rates[2]).to.equal(154900n);
            expect(await darkPool.lpCount()).to.equal(3n);
        });

        it("rejects double registration", async function () {
            const inv = await encryptU64(1000n, darkPoolAddr, lp0.address);
            await expect(
                darkPool.connect(lp0).registerLP(154700, inv.handle, inv.inputProof)
            ).to.be.revertedWithCustomError(darkPool, "AlreadyRegistered");
        });
    });

    // ─── Full lifecycle: happy path ───────────────────────────────────────────
    //
    // Order = 30_000 units.
    //   LP0: inventory 100_000 >= 30_000, rate 154700 → eligible
    //   LP1: inventory  50_000 >= 30_000, rate 154500 → eligible, best rate
    //   LP2: inventory 200_000 >= 30_000, rate 154900 → eligible, worst rate
    // Expected winner: LP1 (index 1)

    describe("full lifecycle — happy path (LP1 wins)", function () {
        let orderId: bigint;

        it("taker submits encrypted order", async function () {
            const order = await encryptU64(30_000n, darkPoolAddr, taker.address);
            const tx = await darkPool.connect(taker).submitOrder(order.handle, order.inputProof);
            const receipt = await tx.wait();
            const parsed = darkPool.interface.parseLog(
                receipt!.logs.find((l: any) => darkPool.interface.parseLog(l)?.name === "OrderSubmitted") as any
            );
            orderId = parsed!.args.orderId;
            expect(orderId).to.equal(0n);
        });

        it("executeMatch emits MatchPending", async function () {
            const tx = await darkPool.executeMatch(orderId);
            const receipt = await tx.wait();
            const parsed = darkPool.interface.parseLog(
                receipt!.logs.find((l: any) => darkPool.interface.parseLog(l)?.name === "MatchPending") as any
            );
            // encWinnerIdxHandle is a non-zero bytes32 (a real encrypted handle)
            expect(parsed!.args.encWinnerIdxHandle).to.not.equal(
                "0x0000000000000000000000000000000000000000000000000000000000000000"
            );
        });

        it("public decrypt reveals winner index == 1 (LP1 has best rate)", async function () {
            const order = await darkPool.orders(orderId);
            const handle = order.encWinnerIdx as string;
            const results = await fhevm.publicDecrypt([handle]);
            const clearIdx = results.clearValues[handle as `0x${string}`];
            expect(clearIdx).to.equal(1n);
        });

        it("finalizeMatch commits winner with KMS proof", async function () {
            const { clearWinnerIdx, matched } = await publicDecryptAndFinalize(darkPool, orderId);
            expect(matched).to.be.true;
            const status = await darkPool.getOrderStatus(orderId);
            expect(status.matchedLPIndex).to.equal(1);
            expect(status.matchedRate).to.equal(154500);
            expect(status.matchedLP).to.equal(lp1.address);
            expect(clearWinnerIdx).to.equal(1);
        });

        it("settleOrder transfers cUSDT from LP1 to taker", async function () {
            await darkPool.settleOrder(orderId);
            const { settled } = await darkPool.getOrderStatus(orderId);
            expect(settled).to.be.true;

            const lastXfer = await mockCUSDT.lastTransfer();
            expect(lastXfer.from).to.equal(lp1.address);
            expect(lastXfer.to).to.equal(taker.address);
        });
    });

    // ─── Negative case 1: no eligible LP ────────────────────────────────────
    //
    // Order = 300_000 units > max inventory (200_000 for LP2).
    // All LPs get effective_rate = uint32.max → winnerIdx stays at 255.

    describe("negative case — no eligible LP (order exceeds all inventories)", function () {
        let orderId: bigint;

        it("submitOrder and executeMatch succeed", async function () {
            const order = await encryptU64(300_000n, darkPoolAddr, taker.address);
            const tx = await darkPool.connect(taker).submitOrder(order.handle, order.inputProof);
            const receipt = await tx.wait();
            const parsed = darkPool.interface.parseLog(
                receipt!.logs.find((l: any) => darkPool.interface.parseLog(l)?.name === "OrderSubmitted") as any
            );
            orderId = parsed!.args.orderId;

            await darkPool.executeMatch(orderId);
        });

        it("public decrypt returns 255 (no-winner sentinel)", async function () {
            const order = await darkPool.orders(orderId);
            const handle = order.encWinnerIdx as string;
            const results = await fhevm.publicDecrypt([handle]);
            const clearIdx = results.clearValues[handle as `0x${string}`];
            expect(clearIdx).to.equal(255n);
        });

        it("finalizeMatch marks order NoMatch", async function () {
            const { matched } = await publicDecryptAndFinalize(darkPool, orderId);
            expect(matched).to.be.false;
        });

        it("settleOrder reverts on NoMatch order", async function () {
            await expect(darkPool.settleOrder(orderId))
                .to.be.revertedWithCustomError(darkPool, "OrderNotMatched");
        });
    });

    // ─── Negative case 2: LP without operator ────────────────────────────────
    //
    // Register a new LP with the best possible rate but no operator approval.
    // finalizeMatch should revert with LPNotOperator instead of settling.

    describe("negative case — LP wins but has not set cUSDT operator", function () {
        let badLP: any;
        let orderId: bigint;

        before(async function () {
            const allSigners = await ethers.getSigners();
            badLP = allSigners[5]; // fresh address, no operator set

            // Register with rate 100 (extremely competitive — will always win)
            const inv = await encryptU64(1_000_000n, darkPoolAddr, badLP.address);
            // Deliberately DO NOT call setOperator
            await darkPool.connect(badLP).registerLP(100, inv.handle, inv.inputProof);
        });

        it("order is matched to badLP (best rate) but finalizeMatch reverts LPNotOperator", async function () {
            const order = await encryptU64(10_000n, darkPoolAddr, taker.address);
            const tx = await darkPool.connect(taker).submitOrder(order.handle, order.inputProof);
            const receipt = await tx.wait();
            const parsed = darkPool.interface.parseLog(
                receipt!.logs.find((l: any) => darkPool.interface.parseLog(l)?.name === "OrderSubmitted") as any
            );
            orderId = parsed!.args.orderId;

            await darkPool.executeMatch(orderId);

            const ord = await darkPool.orders(orderId);
            const handle = ord.encWinnerIdx as string;
            const results = await fhevm.publicDecrypt([handle]);
            const clearIdx = Number(results.clearValues[handle as `0x${string}`]);
            const { decryptionProof } = results;

            // badLP should be the winner (index 3, rate 100), but has no operator approval.
            await expect(
                darkPool.finalizeMatch(orderId, clearIdx, decryptionProof)
            ).to.be.revertedWithCustomError(darkPool, "LPNotOperator");
        });
    });

    // ─── Negative case 3: double-match guard ─────────────────────────────────

    describe("negative case — executeMatch called twice", function () {
        it("second call reverts with AlreadyMatched", async function () {
            const order = await encryptU64(1_000n, darkPoolAddr, taker.address);
            const tx = await darkPool.connect(taker).submitOrder(order.handle, order.inputProof);
            const receipt = await tx.wait();
            const parsed = darkPool.interface.parseLog(
                receipt!.logs.find((l: any) => darkPool.interface.parseLog(l)?.name === "OrderSubmitted") as any
            );
            const oid = parsed!.args.orderId;

            await darkPool.executeMatch(oid);

            await expect(darkPool.executeMatch(oid))
                .to.be.revertedWithCustomError(darkPool, "AlreadyMatched");
        });
    });
});

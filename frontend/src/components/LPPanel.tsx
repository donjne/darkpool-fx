"use client";

import React, { useState } from "react";
import { useAccount, useWriteContract, useReadContract, usePublicClient } from "wagmi";
import { sepolia } from "wagmi/chains";
import { useFhevmInstance, handleToHex } from "@/lib/fhevm";
import {
    DARKPOOL_ADDRESS, CUSDT_ADDRESS, DARKPOOL_ABI, CUSDT_ABI,
    formatRate, parseRate,
} from "@/lib/contracts";

type Step =
    | "idle"
    | "checkOperator"
    | "setOperator"   | "waitOperator"
    | "encryptInventory"
    | "register"      | "waitRegister"
    | "done"
    | "error";

const BUSY: Step[] = ["checkOperator", "setOperator", "waitOperator", "encryptInventory", "register", "waitRegister"];

function Stepper({ current }: { current: 1 | 2 | 3 }) {
    const steps = ["Authorise", "Set terms", "Active"];
    return (
        <div className="flex items-center mb-7">
            {steps.map((label, i) => {
                const n = (i + 1) as 1 | 2 | 3;
                const done   = current > n;
                const active = current === n;
                return (
                    <React.Fragment key={label}>
                        <div className="flex items-center gap-2">
                            <span className={`step-dot ${done ? "step-dot-done" : active ? "step-dot-active" : "step-dot-pending"}`}>
                                {done ? (
                                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                                        <path d="M1.5 5l2.5 2.5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                ) : n}
                            </span>
                            <span className={`text-xs font-medium hidden sm:block ${active ? "text-ink" : "text-ink-muted"}`}>
                                {label}
                            </span>
                        </div>
                        {i < steps.length - 1 && (
                            <div className={`step-line ${done ? "step-line-done" : ""}`} />
                        )}
                    </React.Fragment>
                );
            })}
        </div>
    );
}

function TxLink({ hash }: { hash: `0x${string}` }) {
    return (
        <a href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" rel="noopener noreferrer"
            className="tx-link mt-2 inline-flex items-center gap-1">
            {hash.slice(0, 14)}···{hash.slice(-8)}
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M1.5 8.5l7-7M5 1.5h3v3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </a>
    );
}

export function LPPanel() {
    const { address } = useAccount();
    const fhevmState   = useFhevmInstance();
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient({ chainId: sepolia.id });

    const [rate, setRate]         = useState("1545.00");
    const [inventory, setInventory] = useState("50000");
    const [step, setStep]           = useState<Step>("idle");
    const [statusMsg, setStatusMsg] = useState("");
    const [txHash, setTxHash]       = useState<`0x${string}` | undefined>();
    const [error, setError]         = useState<string | null>(null);

    // Check if already registered
    const { data: lpsData, refetch: refetchLPs } = useReadContract({
        address: DARKPOOL_ADDRESS,
        abi: DARKPOOL_ABI,
        functionName: "getLPs",
        query: { enabled: !!address },
    });
    const lpAddrs = lpsData ? (lpsData as unknown as [string[], number[], boolean[]])[0] : undefined;
    const isAlreadyLP = lpAddrs
        ? lpAddrs.map(a => a.toLowerCase()).includes(address?.toLowerCase() ?? "")
        : false;

    // Read operator status for stepper display
    const { data: isOpData } = useReadContract({
        address: CUSDT_ADDRESS,
        abi: CUSDT_ABI,
        functionName: "isOperator",
        args: address ? [address, DARKPOOL_ADDRESS] : undefined,
        query: { enabled: !!address && !isAlreadyLP },
    });
    const isOpSet = Boolean(isOpData);

    const busy = BUSY.includes(step);

    // Determine which stepper step we're on
    const stepperCurrent: 1 | 2 | 3 = isAlreadyLP ? 3 : (isOpSet || step === "encryptInventory" || step === "register" || step === "waitRegister") ? 2 : 1;

    async function handleRegister() {
        if (fhevmState.status !== "ready" || !address) return;
        const instance = fhevmState.instance;
        setError(null);
        setTxHash(undefined);

        try {
            // ensure operator
            setStep("checkOperator");
            setStatusMsg("Checking cUSDT operator…");
            const isOp = await publicClient!.readContract({
                address: CUSDT_ADDRESS, abi: CUSDT_ABI,
                functionName: "isOperator", args: [address, DARKPOOL_ADDRESS],
            });

            if (!isOp) {
                setStep("setOperator");
                setStatusMsg("Authorising Zarks as cUSDT operator…");
                const expiry = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
                const opHash = await writeContractAsync({
                    address: CUSDT_ADDRESS, abi: CUSDT_ABI,
                    functionName: "setOperator", args: [DARKPOOL_ADDRESS, expiry],
                });
                setStep("waitOperator");
                setStatusMsg("Waiting for authorisation…");
                await publicClient!.waitForTransactionReceipt({ hash: opHash });
            }

            // encrypt and register
            setStep("encryptInventory");
            setStatusMsg("Encrypting inventory…");
            const input = instance.createEncryptedInput(DARKPOOL_ADDRESS, address);
            input.add64(BigInt(inventory));
            const enc = await input.encrypt();
            const handle     = handleToHex(enc.handles[0]);
            const inputProof = handleToHex(enc.inputProof as Uint8Array);

            setStep("register");
            setStatusMsg("Sending registerLP transaction…");
            const rateValue = parseRate(rate);
            const regHash = await writeContractAsync({
                address: DARKPOOL_ADDRESS, abi: DARKPOOL_ABI,
                functionName: "registerLP", args: [rateValue, handle, inputProof],
            });
            setTxHash(regHash);
            setStep("waitRegister");
            setStatusMsg("Waiting for confirmation…");
            await publicClient!.waitForTransactionReceipt({ hash: regHash });

            setStep("done");
            setStatusMsg("Registered.");
            await refetchLPs();
        } catch (e: any) {
            setError(e.shortMessage ?? e.message ?? String(e));
            setStep("error");
        }
    }

    async function handleUpdateInventory() {
        if (fhevmState.status !== "ready" || !address) return;
        const instance = fhevmState.instance;
        setError(null); setTxHash(undefined);
        try {
            setStep("encryptInventory");
            setStatusMsg("Encrypting new inventory…");
            const input = instance.createEncryptedInput(DARKPOOL_ADDRESS, address);
            input.add64(BigInt(inventory));
            const enc = await input.encrypt();
            const handle     = handleToHex(enc.handles[0]);
            const inputProof = handleToHex(enc.inputProof as Uint8Array);

            setStep("register");
            setStatusMsg("Sending updateInventory…");
            const hash = await writeContractAsync({
                address: DARKPOOL_ADDRESS, abi: DARKPOOL_ABI,
                functionName: "updateInventory", args: [handle, inputProof],
            });
            setTxHash(hash);
            setStep("waitRegister");
            setStatusMsg("Waiting for confirmation…");
            await publicClient!.waitForTransactionReceipt({ hash });
            setStep("done");
            setStatusMsg("Inventory updated.");
        } catch (e: any) {
            setError(e.shortMessage ?? e.message ?? String(e));
            setStep("error");
        }
    }

    // active state 
    if (isAlreadyLP) {
        return (
            <div className="card p-6 space-y-5">
                <Stepper current={3} />
                <div className="rounded-xl bg-accent-fg/40 border border-accent/20 px-4 py-3 flex items-center gap-3">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-accent shrink-0">
                        <path d="M8 1.5L2 4v4c0 3.314 2.686 6 6 6s6-2.686 6-6V4L8 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                        <path d="M5.5 8l2 2 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <div>
                        <p className="text-sm font-semibold text-accent">Registered and active</p>
                        <p className="text-xs text-accent-light mt-0.5">Orders that fit your encrypted inventory will match against you.</p>
                    </div>
                </div>

                <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1.5">
                        New encrypted inventory cap
                    </label>
                    <input type="number" value={inventory} onChange={e => setInventory(e.target.value)}
                        disabled={busy} className="field" placeholder="50000" />
                    <p className="text-[11px] text-ink-muted mt-1">
                        Stored as a ciphertext onchain, other LPs cannot see your limit.
                    </p>
                </div>

                {fhevmState.status === "loading" && (
                    <p className="text-xs text-ink-muted flex items-center gap-2"><Spinner />Initialising fhEVM…</p>
                )}
                {fhevmState.status === "error" && (
                    <p className="text-xs text-failure">{fhevmState.error}</p>
                )}

                <button onClick={handleUpdateInventory} disabled={busy || fhevmState.status !== "ready"}
                    className="btn-secondary w-full">
                    {busy ? <><Spinner />{statusMsg}</> : "Update inventory"}
                </button>

                {txHash && <TxLink hash={txHash} />}
                {error && <p className="text-xs text-failure">{error}</p>}
            </div>
        );
    }

    // authorise or autopass if already set
    if (stepperCurrent === 1) {
        return (
            <div className="card p-6 space-y-5">
                <Stepper current={1} />

                <div>
                    <h3 className="text-sm font-semibold text-ink mb-1">Authorise Zarks</h3>
                    <p className="text-sm text-ink-muted leading-relaxed">
                        Zarks needs operator permission on cUSDT to transfer funds when an order matches.
                        This is a one-time onchain permission, scoped to 30 days.
                    </p>
                </div>

                {!address && <p className="text-xs text-ink-muted">Connect your wallet to continue.</p>}
                {fhevmState.status === "loading" && address && (
                    <p className="text-xs text-ink-muted flex items-center gap-2"><Spinner />Initialising fhEVM…</p>
                )}
                {fhevmState.status === "error" && (
                    <p className="text-xs text-failure">{fhevmState.error}</p>
                )}

                <button
                    onClick={handleRegister}
                    disabled={busy || !address || fhevmState.status !== "ready"}
                    className="btn-primary w-full"
                >
                    {busy ? <><Spinner />{statusMsg}</> : "Authorise and register"}
                </button>

                {txHash && <TxLink hash={txHash} />}
                {error && (
                    <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2.5">
                        <p className="text-xs text-failure leading-relaxed">{error}</p>
                        <button onClick={() => { setStep("idle"); setError(null); }}
                            className="text-xs text-failure underline mt-1">Retry</button>
                    </div>
                )}
            </div>
        );
    }

    // set terms (already authorised)
    return (
        <div className="card p-6 space-y-5">
            <Stepper current={2} />

            <div className="space-y-4">
                <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1.5">
                        FX rate (NGN per USDC)
                    </label>
                    <input type="number" step="0.01" value={rate}
                        onChange={e => setRate(e.target.value)}
                        disabled={busy} className="field" placeholder="1545.00" />
                    <p className="text-[11px] text-ink-muted mt-1">
                        Public (takers compare rates across LPs)
                    </p>
                </div>

                <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1.5">
                        Inventory cap (cUSDT)
                        <span className="ml-2 chip chip-accent text-[10px]">encrypted</span>
                    </label>
                    <input type="number" value={inventory}
                        onChange={e => setInventory(e.target.value)}
                        disabled={busy} className="field" placeholder="50000" />
                    <p className="text-[11px] text-ink-muted mt-1">
                        Stored as a ciphertext so other LPs cannot read your limit.
                    </p>
                </div>
            </div>

            {fhevmState.status === "loading" && (
                <p className="text-xs text-ink-muted flex items-center gap-2"><Spinner />Initialising fhEVM…</p>
            )}
            {fhevmState.status === "error" && (
                <p className="text-xs text-failure">{fhevmState.error}</p>
            )}

            <button
                onClick={handleRegister}
                disabled={busy || !address || fhevmState.status !== "ready"}
                className="btn-primary w-full"
            >
                {busy ? <><Spinner />{statusMsg}</> : "Register as LP"}
            </button>

            {txHash && <TxLink hash={txHash} />}
            {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2.5">
                    <p className="text-xs text-failure leading-relaxed">{error}</p>
                    <button onClick={() => { setStep("idle"); setError(null); }}
                        className="text-xs text-failure underline mt-1">Retry</button>
                </div>
            )}
        </div>
    );
}

function Spinner() {
    return (
        <svg className="w-3.5 h-3.5 animate-spin shrink-0" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
        </svg>
    );
}

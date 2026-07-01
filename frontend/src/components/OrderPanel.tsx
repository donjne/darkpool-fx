"use client";

import React, { useState, useEffect } from "react";
import {
    useAccount, useWriteContract, useReadContract, usePublicClient,
} from "wagmi";
import { decodeEventLog } from "viem";
import { sepolia } from "wagmi/chains";
import { useFhevmInstance, handleToHex } from "@/lib/fhevm";
import {
    DARKPOOL_ADDRESS, DARKPOOL_ABI, formatRate, NO_WINNER,
} from "@/lib/contracts";

type FlowStep =
    | "idle"
    | "encrypt"
    | "submit"       | "waitSubmit"
    | "executeMatch" | "waitMatch"
    | "publicDecrypt"
    | "finalizeMatch"| "waitFinalize"
    | "settle"       | "waitSettle"
    | "settled"
    | "noMatch"
    | "error";

const MODAL_STEPS: FlowStep[] = [
    "encrypt", "submit", "waitSubmit",
    "executeMatch", "waitMatch",
    "publicDecrypt",
    "finalizeMatch", "waitFinalize",
    "settle", "waitSettle",
    "settled", "noMatch", "error",
];

interface OrderResult {
    orderId: bigint;
    matchedLP?: string;
    matchedRate?: number;
    amount: string;
}

function EncryptedChip({
    handle,
    revealed,
    matchedLP,
    matchedRate,
}: {
    handle?: `0x${string}`;
    revealed: boolean;
    matchedLP?: string;
    matchedRate?: number;
}) {
    const shortHandle = handle ? `${handle.slice(0, 10)}···${handle.slice(-6)}` : "···";

    return (
        <div className="relative min-h-[5rem] flex items-center">
            {/* Locked state */}
            <div className={`w-full transition-all duration-400 ${revealed ? "opacity-0 blur-md scale-95 pointer-events-none absolute" : "opacity-100 blur-0 scale-100"}`}
                style={{ transitionProperty: "opacity, filter, transform", transitionDuration: "400ms", transitionTimingFunction: "ease-out" }}>
                <div className="flex items-center gap-3 bg-ink-faint rounded-xl px-4 py-3 border border-ink-border">
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="text-ink-muted shrink-0">
                        <path d="M9 1.5L2 5v5c0 4.143 3.134 7.5 7 7.5s7-3.357 7-7.5V5L9 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                        <path d="M7 9h4M9 7.5v3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
                    </svg>
                    <div className="min-w-0">
                        <p className="text-[11px] text-ink-muted">Encrypted winner index</p>
                        <p className="tabnum text-sm text-ink font-medium truncate mt-0.5">{shortHandle}</p>
                    </div>
                    <span className="chip chip-neutral ml-auto shrink-0">euint8</span>
                </div>
            </div>

            {/* Revealed state */}
            <div className={`w-full transition-all duration-400 ${revealed ? "opacity-100 blur-0 scale-100 animate-[reveal-real_0.4s_ease-out_both]" : "opacity-0 blur-md scale-97 pointer-events-none absolute"}`}
                style={{ transitionProperty: "opacity, filter, transform", transitionDuration: "400ms", transitionTimingFunction: "ease-out" }}>
                <div className="flex items-center gap-3 bg-accent-fg/50 rounded-xl px-4 py-3 border border-accent/25">
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="text-accent shrink-0">
                        <path d="M9 1.5L2 5v5c0 4.143 3.134 7.5 7 7.5s7-3.357 7-7.5V5L9 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                        <path d="M6 9l2 2 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <div className="min-w-0">
                        {matchedLP && matchedRate ? (
                            <>
                                <p className="text-[11px] text-accent-light">LP matched</p>
                                <p className="tabnum text-sm font-semibold text-accent mt-0.5">
                                    {formatRate(matchedRate)} NGN/USDC
                                </p>
                                <p className="tabnum text-[11px] text-accent-light truncate mt-0.5">
                                    {matchedLP.slice(0, 10)}···{matchedLP.slice(-8)}
                                </p>
                            </>
                        ) : (
                            <p className="text-sm font-semibold text-ink-muted">No eligible LP</p>
                        )}
                    </div>
                    <span className="chip chip-accent ml-auto shrink-0">revealed</span>
                </div>
            </div>
        </div>
    );
}

function StepRow({
    label,
    status,
    txHash,
}: {
    label: string;
    status: "done" | "active" | "pending";
    txHash?: `0x${string}`;
}) {
    return (
        <div className={`flex items-start gap-3 py-2.5 border-b border-ink-border/50 last:border-0 ${status === "pending" ? "opacity-40" : ""}`}>
            <span className={`step-dot mt-0.5 shrink-0 ${status === "done" ? "step-dot-done" : status === "active" ? "step-dot-active" : "step-dot-pending"}`}>
                {status === "done" ? (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                        <path d="M1.5 5l2.5 2.5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                ) : status === "active" ? (
                    <svg className="animate-spin w-3 h-3" viewBox="0 0 12 12" fill="none">
                        <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="2.5" strokeDasharray="14 8" strokeLinecap="round"/>
                    </svg>
                ) : null}
            </span>
            <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{label}</p>
                {txHash && status !== "pending" && (
                    <a href={`https://sepolia.etherscan.io/tx/${txHash}`} target="_blank" rel="noopener noreferrer"
                        className="tx-link inline-flex items-center gap-1 mt-0.5">
                        {txHash.slice(0, 12)}···{txHash.slice(-8)}
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M1.5 8.5l7-7M5 1.5h3v3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </a>
                )}
            </div>
        </div>
    );
}

function stepStatus(current: FlowStep, target: FlowStep[], next: FlowStep[]): "done" | "active" | "pending" {
    if (next.includes(current)) return "pending";
    if (target.includes(current)) return "active";
    return "done";
}

function TxModal({
    step,
    submitHash,
    matchHash,
    finalizeHash,
    settleHash,
    encWinnerHandle,
    isDecrypted,
    matchedLP,
    matchedRate,
    error,
    onClose,
}: {
    step: FlowStep;
    submitHash?: `0x${string}`;
    matchHash?: `0x${string}`;
    finalizeHash?: `0x${string}`;
    settleHash?: `0x${string}`;
    encWinnerHandle?: `0x${string}`;
    isDecrypted: boolean;
    matchedLP?: string;
    matchedRate?: number;
    error?: string | null;
    onClose: () => void;
}) {
    const terminal = step === "settled" || step === "noMatch" || step === "error";

    // Rows: encrypt + submit, match, decrypt, finalise, settle
    const rows: Array<{ label: string; targetSteps: FlowStep[]; nextSteps: FlowStep[]; hash?: `0x${string}` }> = [
        {
            label: "Encrypt and submit order",
            targetSteps: ["encrypt", "submit", "waitSubmit"],
            nextSteps: ["encrypt"],
            hash: submitHash,
        },
        {
            label: "Request match",
            targetSteps: ["executeMatch", "waitMatch"],
            nextSteps: ["encrypt", "submit", "waitSubmit"],
            hash: matchHash,
        },
        {
            label: "Decrypt winner (Zama KMS)",
            targetSteps: ["publicDecrypt", "finalizeMatch", "waitFinalize"],
            nextSteps: ["encrypt", "submit", "waitSubmit", "executeMatch", "waitMatch"],
        },
        {
            label: "Finalise match",
            targetSteps: ["finalizeMatch", "waitFinalize"],
            nextSteps: ["encrypt", "submit", "waitSubmit", "executeMatch", "waitMatch", "publicDecrypt"],
            hash: finalizeHash,
        },
        {
            label: "Settle (confidential transfer)",
            targetSteps: ["settle", "waitSettle", "settled"],
            nextSteps: ["encrypt", "submit", "waitSubmit", "executeMatch", "waitMatch", "publicDecrypt", "finalizeMatch", "waitFinalize"],
            hash: settleHash,
        },
    ];

    const showDecrypt = ["publicDecrypt", "finalizeMatch", "waitFinalize", "settle", "waitSettle", "settled", "noMatch"].includes(step);

    return (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Order progress">
            <div className="modal-panel glass">
                <div className="flex items-center justify-between mb-5">
                    <h3 className="text-display-md text-ink italic">
                        {terminal
                            ? step === "settled" ? "Order settled" : step === "noMatch" ? "No match" : "Error"
                            : "Processing order"}
                    </h3>
                    {terminal && (
                        <button onClick={onClose} className="btn-ghost -mr-1" aria-label="Close">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                                <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
                            </svg>
                        </button>
                    )}
                </div>

                {/* Step rows */}
                <div className="mb-4">
                    {rows.map(r => (
                        <StepRow
                            key={r.label}
                            label={r.label}
                            status={stepStatus(step, r.targetSteps as FlowStep[], r.nextSteps as FlowStep[])}
                            txHash={r.hash}
                        />
                    ))}
                </div>

                {/* Encrypted chip — shows during and after decryption */}
                {showDecrypt && (
                    <div className="my-4">
                        <p className="text-[11px] font-medium text-ink-muted uppercase tracking-wider mb-2">
                            Winner index
                        </p>
                        <EncryptedChip
                            handle={encWinnerHandle}
                            revealed={isDecrypted}
                            matchedLP={matchedLP}
                            matchedRate={matchedRate}
                        />
                    </div>
                )}

                {/* Terminal states */}
                {step === "settled" && (
                    <div className="mt-4 rounded-xl bg-accent-fg/40 border border-accent/20 px-4 py-3">
                        <p className="text-sm font-semibold text-accent">
                            Settlement complete
                        </p>
                        {matchedRate && (
                            <p className="tabnum text-sm text-accent-light mt-0.5">
                                Rate: {formatRate(matchedRate)} NGN/USDC
                            </p>
                        )}
                        {settleHash && (
                            <a href={`https://sepolia.etherscan.io/tx/${settleHash}`} target="_blank" rel="noopener noreferrer"
                                className="tx-link mt-1.5 inline-flex items-center gap-1">
                                Settlement tx ↗
                            </a>
                        )}
                    </div>
                )}

                {step === "noMatch" && (
                    <div className="mt-4 rounded-xl bg-ink-faint border border-ink-border px-4 py-3">
                        <p className="text-sm font-semibold text-ink">No eligible LP</p>
                        <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                            No LP had sufficient encrypted inventory to cover your order size. Try a smaller amount.
                        </p>
                    </div>
                )}

                {step === "error" && error && (
                    <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3">
                        <p className="text-sm font-semibold text-failure">Error</p>
                        <p className="text-xs text-failure mt-0.5 leading-relaxed break-words">{error}</p>
                    </div>
                )}

                {terminal && (
                    <button onClick={onClose} className="btn-secondary w-full mt-5">
                        {step === "settled" ? "Done" : "Close"}
                    </button>
                )}
            </div>
        </div>
    );
}

export function OrderPanel() {
    const { address } = useAccount();
    const fhevmState = useFhevmInstance();
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient({ chainId: sepolia.id });

    const [amount, setAmount]     = useState("10000");
    const [step, setStep]         = useState<FlowStep>("idle");
    const [error, setError]       = useState<string | null>(null);
    const [result, setResult]     = useState<OrderResult | null>(null);

    // Per-tx hashes
    const [submitHash,   setSubmitHash]   = useState<`0x${string}` | undefined>();
    const [matchHash,    setMatchHash]    = useState<`0x${string}` | undefined>();
    const [finalizeHash, setFinalizeHash] = useState<`0x${string}` | undefined>();
    const [settleHash,   setSettleHash]   = useState<`0x${string}` | undefined>();

    // Decryption state
    const [encWinnerHandle, setEncWinnerHandle] = useState<`0x${string}` | undefined>();
    const [isDecrypted, setIsDecrypted]         = useState(false);
    const [matchedLP,   setMatchedLP]           = useState<string | undefined>();
    const [matchedRate, setMatchedRate]         = useState<number | undefined>();

    const { data: orderCount, refetch: refetchCount } = useReadContract({
        address: DARKPOOL_ADDRESS,
        abi: DARKPOOL_ABI,
        functionName: "orderCount",
    });

    const modalOpen = MODAL_STEPS.includes(step);

    function resetFlow() {
        setStep("idle");
        setError(null);
        setResult(null);
        setSubmitHash(undefined);
        setMatchHash(undefined);
        setFinalizeHash(undefined);
        setSettleHash(undefined);
        setEncWinnerHandle(undefined);
        setIsDecrypted(false);
        setMatchedLP(undefined);
        setMatchedRate(undefined);
    }

    async function runFlow() {
        if (fhevmState.status !== "ready" || !address) return;
        const instance = fhevmState.instance;
        setError(null);

        try {
            // Encrypt
            setStep("encrypt");
            const input = instance.createEncryptedInput(DARKPOOL_ADDRESS, address);
            input.add64(BigInt(amount));
            const enc = await input.encrypt();
            const encHandle  = handleToHex(enc.handles[0]);
            const inputProof = handleToHex(enc.inputProof as Uint8Array);

            // Submit
            setStep("submit");
            const subHash = await writeContractAsync({
                address: DARKPOOL_ADDRESS, abi: DARKPOOL_ABI,
                functionName: "submitOrder", args: [encHandle, inputProof],
            });
            setSubmitHash(subHash);
            setStep("waitSubmit");
            const subReceipt = await publicClient!.waitForTransactionReceipt({ hash: subHash });

            let orderId: bigint | undefined;
            for (const log of subReceipt.logs) {
                try {
                    const p = decodeEventLog({ abi: DARKPOOL_ABI, data: log.data, topics: log.topics, eventName: "OrderSubmitted" });
                    orderId = p.args.orderId as bigint;
                    break;
                } catch { /* not this log */ }
            }
            if (orderId === undefined) throw new Error("OrderSubmitted event not found");

            // Execute match
            setStep("executeMatch");
            const mHash = await writeContractAsync({
                address: DARKPOOL_ADDRESS, abi: DARKPOOL_ABI,
                functionName: "executeMatch", args: [orderId],
            });
            setMatchHash(mHash);
            setStep("waitMatch");
            const mReceipt = await publicClient!.waitForTransactionReceipt({ hash: mHash });

            let encWinner: `0x${string}` | undefined;
            for (const log of mReceipt.logs) {
                try {
                    const p = decodeEventLog({ abi: DARKPOOL_ABI, data: log.data, topics: log.topics, eventName: "MatchPending" });
                    encWinner = p.args.encWinnerIdxHandle as `0x${string}`;
                    break;
                } catch { /* not this log */ }
            }
            if (!encWinner) throw new Error("MatchPending event not found");
            setEncWinnerHandle(encWinner);

            // Public decrypt (KMS)
            setStep("publicDecrypt");
            const decResult = await instance.publicDecrypt([encWinner]);
            const clearWinner    = Number(decResult.clearValues[encWinner]);
            const decryptionProof = handleToHex(decResult.decryptionProof as any);
            setIsDecrypted(true);

            // Finalise
            setStep("finalizeMatch");
            const finHash = await writeContractAsync({
                address: DARKPOOL_ADDRESS, abi: DARKPOOL_ABI,
                functionName: "finalizeMatch", args: [orderId, clearWinner, decryptionProof],
            });
            setFinalizeHash(finHash);
            setStep("waitFinalize");
            await publicClient!.waitForTransactionReceipt({ hash: finHash });

            if (clearWinner === NO_WINNER) {
                setStep("noMatch");
                setResult({ orderId, amount });
                await refetchCount();
                return;
            }

            // Read match details
            const os = await publicClient!.readContract({
                address: DARKPOOL_ADDRESS, abi: DARKPOOL_ABI,
                functionName: "getOrderStatus", args: [orderId],
            }) as unknown as readonly [boolean, boolean, number, string, number];
            setMatchedLP(os[3]);
            setMatchedRate(os[4]);

            // Settle
            setStep("settle");
            const sHash = await writeContractAsync({
                address: DARKPOOL_ADDRESS, abi: DARKPOOL_ABI,
                functionName: "settleOrder", args: [orderId],
            });
            setSettleHash(sHash);
            setStep("waitSettle");
            await publicClient!.waitForTransactionReceipt({ hash: sHash });

            setStep("settled");
            setResult({ orderId, matchedLP: os[3], matchedRate: os[4], amount });
            await refetchCount();
        } catch (e: any) {
            setError(e.shortMessage ?? e.message ?? String(e));
            setStep("error");
        }
    }

    return (
        <>
            <div className="card p-6 space-y-5">
                {/* Amount input */}
                <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1.5">
                        Order size (cUSDT)
                        <span className="ml-2 chip chip-accent text-[10px]">encrypted</span>
                    </label>
                    <input
                        type="number"
                        value={amount}
                        onChange={e => setAmount(e.target.value)}
                        className="field text-lg"
                        placeholder="10000"
                    />
                    <p className="text-[11px] text-ink-muted mt-1">
                        Encrypted on the client — no one sees your order size before settlement.
                    </p>
                </div>

                {/* Order count */}
                {orderCount !== undefined && (
                    <p className="text-xs text-ink-muted">
                        {orderCount.toString()} order{orderCount !== 1n ? "s" : ""} matched so far
                    </p>
                )}

                {!address && <p className="text-xs text-ink-muted">Connect your wallet to place an order.</p>}
                {fhevmState.status === "loading" && address && (
                    <p className="text-xs text-ink-muted flex items-center gap-2">
                        <svg className="w-3 h-3 animate-spin shrink-0" viewBox="0 0 12 12" fill="none">
                            <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="2.5" strokeDasharray="14 8" strokeLinecap="round"/>
                        </svg>
                        Initialising fhEVM…
                    </p>
                )}
                {fhevmState.status === "error" && (
                    <p className="text-xs text-failure">{fhevmState.error}</p>
                )}

                <button
                    onClick={runFlow}
                    disabled={!address || fhevmState.status !== "ready"}
                    className="btn-primary w-full"
                >
                    Submit encrypted order
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <path d="M2 7h10M8 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                </button>

                {/* Last result summary (after modal closed) */}
                {result && !modalOpen && (
                    <div className={`rounded-xl border px-4 py-3 ${result.matchedRate ? "bg-accent-fg/30 border-accent/20" : "bg-ink-faint border-ink-border"}`}>
                        <p className="text-sm font-semibold text-ink">
                            {result.matchedRate ? "Settled" : "No match"} — order #{result.orderId.toString()}
                        </p>
                        {result.matchedRate && (
                            <p className="tabnum text-sm text-accent-light mt-0.5">
                                {formatRate(result.matchedRate)} NGN/USDC
                            </p>
                        )}
                        <button onClick={resetFlow} className="text-xs text-ink-muted underline underline-offset-2 mt-2">
                            New order
                        </button>
                    </div>
                )}
            </div>

            {/* Progress modal */}
            {modalOpen && (
                <TxModal
                    step={step}
                    submitHash={submitHash}
                    matchHash={matchHash}
                    finalizeHash={finalizeHash}
                    settleHash={settleHash}
                    encWinnerHandle={encWinnerHandle}
                    isDecrypted={isDecrypted}
                    matchedLP={matchedLP}
                    matchedRate={matchedRate}
                    error={error}
                    onClose={resetFlow}
                />
            )}
        </>
    );
}

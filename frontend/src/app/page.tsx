"use client";

import React, { useState, useEffect } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { useRouter } from "next/navigation";
import Image from "next/image";

function Wordmark({ size = "base" }: { size?: "sm" | "base" | "lg" }) {
    const h = { sm: 20, base: 24, lg: 28 }[size];
    const w = Math.round(h * (437 / 116));
    return <Image src="/logo.png" alt="Zarks" height={h} width={w} priority />;
}

function HowItWorksModal({ onClose }: { onClose: () => void }) {
    useEffect(() => {
        const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        document.addEventListener("keydown", handler);
        return () => document.removeEventListener("keydown", handler);
    }, [onClose]);

    const steps = [
        {
            n: "01",
            title: "LPs post encrypted inventory",
            body: "Liquidity providers register with a public FX rate and an onchain encrypted inventory cap. Competitors cannot map your book — the cap is a ciphertext.",
        },
        {
            n: "02",
            title: "Takers submit encrypted orders",
            body: "Order size is encrypted client-side using the Zama SDK before the transaction is broadcast. It never appears as plaintext in the mempool or on the ledger.",
        },
        {
            n: "03",
            title: "The coprocessor matches privately",
            body: "The fhEVM coprocessor evaluates the encrypted comparison: does each LP's inventory cover the order? The winner index stays encrypted throughout.",
        },
        {
            n: "04",
            title: "KMS decrypts only the winner",
            body: "The Zama key-management service decrypts just the winner index under a cryptographic proof. The contract verifies the proof onchain before finalizing.",
        },
        {
            n: "05",
            title: "Settlement via confidential transfer",
            body: "Settlement calls confidentialTransferFrom on the cUSDT token — an ERC-7984 confidential ERC-20. The transfer amount is never revealed onchain.",
        },
    ];

    return (
        <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="How Zarks works">
            <div className="modal-panel glass" onClick={e => e.stopPropagation()}>
                <div className="flex items-start justify-between mb-6">
                    <div>
                        <h2 className="text-display-md text-ink italic">How it works</h2>
                        <p className="text-sm text-ink-muted mt-1">
                            Five steps, fully onchain, fully encrypted.
                        </p>
                    </div>
                    <button onClick={onClose} className="btn-ghost ml-4 -mt-1 -mr-1 text-ink-muted" aria-label="Close">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                            <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
                        </svg>
                    </button>
                </div>

                <div className="space-y-4">
                    {steps.map(s => (
                        <div key={s.n} className="flex gap-4">
                            <span className="tabnum text-xs text-ink-muted mt-0.5 w-5 shrink-0">{s.n}</span>
                            <div>
                                <p className="text-sm font-semibold text-ink mb-0.5">{s.title}</p>
                                <p className="text-sm text-ink-muted leading-relaxed">{s.body}</p>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="mt-6 pt-4 border-t border-ink-border">
                    <p className="text-xs text-ink-muted">
                        Built on{" "}
                        <a href="https://docs.zama.org/protocol" target="_blank" rel="noopener noreferrer" className="tx-link">
                            Zama fhEVM v0.11
                        </a>
                        {" "}· Sepolia Contract ·{" "}
                        <a
                            href="https://sepolia.etherscan.io/address/0x195Ab2f6E5A08e699865fc5e1BC7D9dcfbBed47D"
                            target="_blank" rel="noopener noreferrer" className="tx-link"
                        >
                            0x195A···d47D
                        </a>
                    </p>
                </div>
            </div>
        </div>
    );
}

function EncryptedChipDemo() {
    return (
        <div className="relative select-none" aria-hidden="true">
            <div className="glass rounded-2xl p-5 w-72 overflow-hidden relative">
                <div className="text-[10px] font-medium text-ink-muted uppercase tracking-widest mb-3">
                    Live order matching
                </div>
                <div className="animate-[chip-lock_6s_ease-in-out_infinite]">
                    <div className="flex items-center gap-2.5 bg-ink-faint/70 rounded-xl px-3.5 py-3 border border-ink-border">
                        <ShieldIcon locked className="text-ink-muted w-4 h-4 shrink-0" />
                        <div>
                            <div className="tabnum text-xs text-ink-muted">Encrypted order</div>
                            <div className="tabnum text-sm font-medium text-ink tracking-tighter mt-0.5">
                                0x9f3a···4b2c
                            </div>
                        </div>
                        <span className="ml-auto chip chip-neutral">euint64</span>
                    </div>
                    <div className="flex justify-center py-2.5">
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="text-ink-muted">
                            <path d="M7 1v12M7 13l-4-4M7 13l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    </div>
                    <div className="flex items-center gap-2.5 bg-ink-faint/40 rounded-xl px-3.5 py-3 border border-dashed border-ink-border">
                        <div className="w-4 h-4 rounded-full border-2 border-ink-border shrink-0" />
                        <div className="tabnum text-sm text-ink-muted">Matching…</div>
                    </div>
                </div>
                <div className="animate-[chip-reveal_6s_ease-in-out_infinite] absolute inset-x-5 top-[2.75rem]">
                    <div className="flex items-center gap-2.5 bg-accent-fg/50 rounded-xl px-3.5 py-3 border border-accent/20">
                        <ShieldIcon locked={false} className="text-accent w-4 h-4 shrink-0" />
                        <div>
                            <div className="text-xs text-accent-light">Decrypted</div>
                            <div className="tabnum text-sm font-semibold text-accent mt-0.5 tracking-tight">
                                50,000 cUSDT
                            </div>
                        </div>
                        <span className="ml-auto chip chip-accent">matched</span>
                    </div>
                    <div className="flex justify-center py-2">
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="text-accent">
                            <path d="M7 1v12M7 13l-4-4M7 13l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    </div>
                    <div className="flex items-center gap-2.5 bg-accent-fg/40 rounded-xl px-3.5 py-3 border border-accent/15">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-accent shrink-0">
                            <path d="M2.5 8.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        <div>
                            <div className="text-xs text-accent-light">Rate locked</div>
                            <div className="tabnum text-sm font-semibold text-accent mt-0.5">1,545.00 NGN/USDC</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

function ShieldIcon({ locked, className }: { locked: boolean; className?: string }) {
    return locked ? (
        <svg className={className} viewBox="0 0 16 16" fill="none">
            <path d="M8 1.5L2 4v4c0 3.314 2.686 6 6 6s6-2.686 6-6V4L8 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
            <path d="M6 7.5h4M8 6v3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
        </svg>
    ) : (
        <svg className={className} viewBox="0 0 16 16" fill="none">
            <path d="M8 1.5L2 4v4c0 3.314 2.686 6 6 6s6-2.686 6-6V4L8 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
            <path d="M5.5 8l2 2 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
    );
}

const VALUES = [
    {
        icon: (
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M9 1.5L2 5v5c0 4.143 3.134 7.5 7 7.5s7-3.357 7-7.5V5L9 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                <path d="M7 9l1.5 1.5L11.5 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
        ),
        label: "Hidden order size",
        body:  "Your order is encrypted on the client before broadcast. It never appears as plaintext in the mempool or on any LP's screen.",
    },
    {
        icon: (
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <rect x="2" y="5" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.5"/>
                <path d="M6 5V4a3 3 0 016 0v1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                <circle cx="9" cy="10" r="1.5" fill="currentColor"/>
            </svg>
        ),
        label: "Sealed LP inventory",
        body:  "Liquidity providers set an encrypted cap. Competitors cannot map your book depth, and failed matches reveal nothing about your limit.",
    },
    {
        icon: (
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M9 2L2 6l7 4 7-4-7-4z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                <path d="M2 12l7 4 7-4M2 9l7 4 7-4" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
            </svg>
        ),
        label: "Confidential settlement",
        body:  "Settlement calls confidentialTransferFrom on an ERC-7984 token. The transfer amount is never revealed onchain.",
    },
];

function LaunchAppButton({ size = "base", className = "" }: { size?: "sm" | "base"; className?: string }) {
    const { openConnectModal } = useConnectModal();
    const { isConnected } = useAccount();
    const router = useRouter();

    useEffect(() => {
        if (isConnected) router.push("/trade");
    }, [isConnected, router]);

    return (
        <button
            onClick={openConnectModal}
            className={`btn-primary ${size === "sm" ? "!py-2 !px-4 !text-sm" : ""} ${className}`}
        >
            Launch app
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M2 7h10M8 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
        </button>
    );
}

export default function Landing() {
    const [howOpen, setHowOpen] = useState(false);

    return (
        <div className="bg-canvas min-h-dvh flex flex-col">
            <header className="glass-nav sticky top-0 z-30">
                <div className="mx-auto max-w-5xl px-5 h-14 flex items-center justify-between">
                    <Wordmark />
                    <LaunchAppButton size="sm" />
                </div>
            </header>
            <main className="flex-1 flex items-center">
                <div className="mx-auto max-w-5xl px-5 py-14 lg:py-20 w-full">
                    <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">

                        <div>
                            <h1 className="text-display-xl text-ink italic mb-5">
                                Encrypted FX,<br />
                                <span className="not-italic font-[300]">nothing leaks.</span>
                            </h1>

                            <p className="text-[1.0625rem] text-ink-muted leading-relaxed mb-8 max-w-[34rem]">
                                Order sizes and LP inventory stay encrypted onchain via{" "}
                                <a href="https://docs.zama.org/protocol" target="_blank" rel="noopener noreferrer"
                                    className="text-ink underline underline-offset-2 decoration-ink-border hover:decoration-ink-muted transition-colors">
                                    Zama fhEVM
                                </a>
                                . Settlement uses real{" "}
                                <span className="tabnum text-[0.9375rem]">confidentialTransferFrom</span>
                                {" "}on Sepolia.
                            </p>

                            <div className="flex flex-wrap items-center gap-3">
                                <LaunchAppButton />
                                <button
                                    onClick={() => setHowOpen(true)}
                                    className="btn-ghost text-ink-muted"
                                >
                                    How it works
                                    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                                        <path d="M2 6.5h9M7.5 3l3.5 3.5L7.5 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                </button>
                            </div>
                        </div>

                        <div className="flex justify-center lg:justify-end">
                            <EncryptedChipDemo />
                        </div>
                    </div>
                </div>
            </main>
            <section className="border-t border-ink-border/70">
                <div className="mx-auto max-w-5xl px-5 py-10">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8">
                        {VALUES.map(v => (
                            <div key={v.label}>
                                <div className="text-accent mb-2.5">{v.icon}</div>
                                <p className="text-sm font-semibold text-ink mb-1">{v.label}</p>
                                <p className="text-sm text-ink-muted leading-relaxed">{v.body}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
            <footer className="border-t border-ink-border/50 py-4">
                <div className="mx-auto max-w-5xl px-5">
                    <p className="text-[11px] text-ink-muted">
                        Built on{" "}
                        <a href="https://docs.zama.org/protocol" target="_blank" rel="noopener noreferrer"
                            className="underline underline-offset-2">
                            Zama fhEVM v0.11
                        </a>
                        {" "}· Sepolia Contract ·{" "}
                        <a
                            href="https://sepolia.etherscan.io/address/0x195Ab2f6E5A08e699865fc5e1BC7D9dcfbBed47D"
                            target="_blank" rel="noopener noreferrer"
                            className="tabnum underline underline-offset-2"
                        >
                            0x195Ab2f6E5A08e699865fc5e1BC7D9dcfbBed47D
                        </a>
                    </p>
                </div>
            </footer>

            {howOpen && <HowItWorksModal onClose={() => setHowOpen(false)} />}
        </div>
    );
}

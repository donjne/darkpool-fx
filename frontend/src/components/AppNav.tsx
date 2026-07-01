"use client";

import React, { useState, useRef, useEffect } from "react";
import { useAccount, useDisconnect } from "wagmi";
import Link from "next/link";
import Image from "next/image";

export function AppNav() {
    const { address } = useAccount();
    const { disconnect } = useDisconnect();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handler(e: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
            }
        }
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, []);

    const short = address ? `${address.slice(0, 6)}···${address.slice(-4)}` : "";

    return (
        <header className="glass-nav sticky top-0 z-30">
            <div className="mx-auto max-w-5xl px-5 h-14 flex items-center justify-between">
                {/* Wordmark */}
                <Link href="/trade" className="hover:opacity-80 transition-opacity flex items-center">
                    <Image src="/logo.png" alt="Zarks" height={24} width={90} priority />
                </Link>

                {/* Right controls */}
                <div className="flex items-center gap-3">
                    {/* Network pill */}
                    <span className="chip chip-neutral hidden sm:inline-flex">
                        <span className="w-1.5 h-1.5 rounded-full bg-ink-muted/60" />
                        Sepolia
                    </span>

                    {/* Wallet control */}
                    <div className="relative" ref={menuRef}>
                        <button
                            onClick={() => setMenuOpen(o => !o)}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ink-faint border border-ink-border hover:bg-ink-border/60 transition-colors"
                            aria-expanded={menuOpen}
                        >
                            <span className="w-2 h-2 rounded-full bg-accent" />
                            <span className="tabnum text-sm text-ink font-medium">{short}</span>
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className={`text-ink-muted transition-transform ${menuOpen ? "rotate-180" : ""}`}>
                                <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                        </button>

                        {menuOpen && (
                            <div className="absolute right-0 top-full mt-2 w-44 glass rounded-xl py-1 shadow-lg z-40 animate-[_slide-up_0.18s_ease-out_both]">
                                <button
                                    onClick={() => { navigator.clipboard.writeText(address ?? ""); setMenuOpen(false); }}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-ink hover:bg-black/5 transition-colors text-left"
                                >
                                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="4" y="4" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.25"/><path d="M2 10V2h8" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/></svg>
                                    Copy address
                                </button>
                                <button
                                    onClick={() => { disconnect(); setMenuOpen(false); }}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-failure hover:bg-black/5 transition-colors text-left"
                                >
                                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M5 7h7M9 4.5L11.5 7 9 9.5M7.5 2H2.5A1 1 0 001.5 3v8a1 1 0 001 1H7.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"/></svg>
                                    Disconnect
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </header>
    );
}

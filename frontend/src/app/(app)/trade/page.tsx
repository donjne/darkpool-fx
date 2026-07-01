"use client";

import React from "react";
import Link from "next/link";
import { useReadContract } from "wagmi";
import { DARKPOOL_ADDRESS, DARKPOOL_ABI, formatRate } from "@/lib/contracts";
import { PoolView } from "@/components/PoolView";

function PathCard({
    href,
    title,
    sub,
    action,
    icon,
}: {
    href: string;
    title: string;
    sub: string;
    action: string;
    icon: React.ReactNode;
}) {
    return (
        <Link href={href} className="block group">
            <div className="card p-6 h-full transition-shadow duration-150 group-hover:shadow-md group-hover:border-accent/30">
                <div className="text-accent mb-4">{icon}</div>
                <h2 className="text-display-md text-ink mb-2">{title}</h2>
                <p className="text-sm text-ink-muted leading-relaxed mb-6">{sub}</p>
                <span className="btn-primary w-fit">{action}</span>
            </div>
        </Link>
    );
}

export default function TradePage() {
    const { data: lpsData } = useReadContract({
        address: DARKPOOL_ADDRESS,
        abi: DARKPOOL_ABI,
        functionName: "getLPs",
        query: { refetchInterval: 30_000 },
    });
    const { data: orderCount } = useReadContract({
        address: DARKPOOL_ADDRESS,
        abi: DARKPOOL_ABI,
        functionName: "orderCount",
        query: { refetchInterval: 30_000 },
    });

    const lpAddrs  = (lpsData as any)?.[0] as string[] | undefined;
    const lpRates  = (lpsData as any)?.[1] as number[] | undefined;
    const lpActive = (lpsData as any)?.[2] as boolean[] | undefined;
    const activeLPs = lpAddrs?.filter((_, i) => lpActive?.[i]).length ?? 0;
    const bestRate  = lpRates?.reduce((best, r) => (r > 0 && r < best ? r : best), Infinity);
    const orders    = Number(orderCount ?? 0n);

    return (
        <main className="mx-auto max-w-5xl px-5 py-10">
            <div className="flex flex-wrap items-center gap-6 mb-10 pb-8 border-b border-ink-border">
                <Stat label="Active LPs" value={activeLPs.toString()} />
                {bestRate && bestRate !== Infinity && (
                    <Stat label="Best rate" value={`${formatRate(bestRate)} NGN/USDC`} mono />
                )}
                <Stat label="Total orders" value={orders.toString()} />
            </div>
            <div className="grid sm:grid-cols-2 gap-5 mb-12">
                <PathCard
                    href="/lp"
                    title="Provide liquidity"
                    sub="Register with a public FX rate and an encrypted inventory cap. Earn spread on matched orders."
                    action="Open LP desk"
                    icon={
                        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                            <rect x="2" y="10" width="24" height="14" rx="3" stroke="currentColor" strokeWidth="1.75"/>
                            <path d="M8 10V7a6 6 0 1112 0v3" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
                            <circle cx="14" cy="17" r="2.5" fill="currentColor" opacity=".3"/>
                        </svg>
                    }
                />
                <PathCard
                    href="/order"
                    title="Send an order"
                    sub="Submit an encrypted order size. The best-rate LP whose inventory covers your amount wins the match."
                    action="Place order"
                    icon={
                        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                            <path d="M4 14h20M14 4l10 10-10 10" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    }
                />
            </div>
            <div className="border-t border-ink-border pt-8">
                <h3 className="text-xs font-semibold uppercase tracking-widest text-ink-muted mb-5">
                    Pool state
                </h3>
                <PoolView />
            </div>
        </main>
    );
}

function Stat({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
    return (
        <div>
            <p className="text-xs text-ink-muted mb-0.5">{label}</p>
            <p className={`text-lg font-semibold text-ink ${mono ? "tabnum" : ""}`}>{value}</p>
        </div>
    );
}

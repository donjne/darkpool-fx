"use client";

import React from "react";
import { useReadContract } from "wagmi";
import { DARKPOOL_ADDRESS, DARKPOOL_ABI, formatRate } from "@/lib/contracts";

const STATUS_LABEL: Record<number, string> = { 0: "Pending", 1: "Matched", 2: "Settled" };
const STATUS_CLASS: Record<number, string> = {
    0: "chip-pending",
    1: "chip-neutral",
    2: "chip-accent",
};

function short(addr: string) { return `${addr.slice(0, 6)}···${addr.slice(-4)}`; }

export function PoolView() {
    const { data: lpsData, isLoading: lpsLoading } = useReadContract({
        address: DARKPOOL_ADDRESS,
        abi: DARKPOOL_ABI,
        functionName: "getLPs",
        query: { refetchInterval: 15_000 },
    });
    const { data: orderCount } = useReadContract({
        address: DARKPOOL_ADDRESS,
        abi: DARKPOOL_ABI,
        functionName: "orderCount",
        query: { refetchInterval: 15_000 },
    });

    const lpAddrs  = (lpsData as any)?.[0] as string[]  | undefined;
    const lpRates  = (lpsData as any)?.[1] as number[]  | undefined;
    const lpActive = (lpsData as any)?.[2] as boolean[] | undefined;
    const count    = Number(orderCount ?? 0n);

    return (
        <div className="grid sm:grid-cols-2 gap-8">
            {/* LP roster */}
            <section>
                <h4 className="text-xs font-semibold uppercase tracking-widest text-ink-muted mb-3">
                    Liquidity providers
                </h4>
                {lpsLoading ? (
                    <SkeletonRows n={2} />
                ) : !lpAddrs?.length ? (
                    <Empty msg="No LPs registered." />
                ) : (
                    <div className="space-y-2">
                        {lpAddrs.map((addr, i) => (
                            <div key={addr}
                                className={`card px-4 py-3 flex items-center justify-between ${!lpActive?.[i] ? "opacity-40" : ""}`}>
                                <div>
                                    <p className="tabnum text-sm text-ink">{short(addr)}</p>
                                    {!lpActive?.[i] && <p className="text-[10px] text-ink-muted">inactive</p>}
                                </div>
                                <div className="text-right">
                                    <p className="tabnum text-sm font-semibold text-accent">{formatRate(lpRates?.[i] ?? 0)}</p>
                                    <p className="text-[10px] text-ink-muted">NGN/USDC</p>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* Order book */}
            <section>
                <h4 className="text-xs font-semibold uppercase tracking-widest text-ink-muted mb-3">
                    Orders ({count})
                </h4>
                {count === 0 ? (
                    <Empty msg="No orders yet." />
                ) : (
                    <div className="space-y-2">
                        {Array.from({ length: count }, (_, i) => (
                            <OrderRow key={i} orderId={BigInt(i)} />
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}

function OrderRow({ orderId }: { orderId: bigint }) {
    const { data, isLoading } = useReadContract({
        address: DARKPOOL_ADDRESS,
        abi: DARKPOOL_ABI,
        functionName: "orders",
        args: [orderId],
        query: { refetchInterval: 20_000 },
    });

    if (isLoading) return <div className="h-14 animate-pulse rounded-xl bg-ink-faint border border-ink-border" />;
    if (!data) return null;

    const [taker, , , statusRaw, , matchedLP, matchedRate] = data as [
        string, `0x${string}`, bigint, number, number, string, number, `0x${string}`
    ];
    const status = Number(statusRaw);

    return (
        <div className="card px-4 py-3">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                        <span className="tabnum text-xs font-medium text-ink">#{orderId.toString()}</span>
                        <span className={`chip ${STATUS_CLASS[status] ?? "chip-neutral"}`}>
                            {STATUS_LABEL[status] ?? "—"}
                        </span>
                    </div>
                    <p className="tabnum text-[11px] text-ink-muted truncate">taker: {short(taker)}</p>
                    {status >= 1 && matchedLP && matchedLP !== "0x0000000000000000000000000000000000000000" && (
                        <p className="tabnum text-[11px] text-ink-muted truncate">LP: {short(matchedLP)}</p>
                    )}
                </div>
                {status >= 1 && matchedRate > 0 ? (
                    <div className="shrink-0 text-right">
                        <p className="tabnum text-sm font-semibold text-accent">{formatRate(matchedRate)}</p>
                        <p className="text-[10px] text-ink-muted">NGN/USDC</p>
                    </div>
                ) : status === 0 ? (
                    <span className="tabnum text-[11px] text-ink-muted shrink-0">size encrypted</span>
                ) : null}
            </div>
        </div>
    );
}

function SkeletonRows({ n }: { n: number }) {
    return (
        <div className="space-y-2">
            {Array.from({ length: n }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-ink-faint border border-ink-border" />
            ))}
        </div>
    );
}

function Empty({ msg }: { msg: string }) {
    return (
        <div className="rounded-xl border border-dashed border-ink-border px-4 py-6 text-center">
            <p className="text-xs text-ink-muted">{msg}</p>
        </div>
    );
}

"use client";

import React from "react";
import Link from "next/link";
import { OrderPanel } from "@/components/OrderPanel";

export default function OrderPage() {
    return (
        <main className="mx-auto max-w-lg px-5 py-10">
            <div className="mb-7">
                <Link href="/trade" className="btn-ghost text-ink-muted -ml-2 mb-3 inline-flex">
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <path d="M10 7H2M5 3.5L1.5 7 5 10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    Back
                </Link>
                <h1 className="text-display-lg text-ink italic">Place order</h1>
                <p className="text-sm text-ink-muted mt-1.5 leading-relaxed">
                    Your order size is encrypted before broadcast. The matching and settlement happen onchain.
                </p>
            </div>
            <OrderPanel />
        </main>
    );
}

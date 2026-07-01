"use client";

import React, { useEffect } from "react";
import { useAccount } from "wagmi";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useFhevmInstance } from "@/lib/fhevm";

export default function AppLayout({ children }: { children: React.ReactNode }) {
    const { isConnected, isConnecting } = useAccount();
    const router = useRouter();

    // Pre-warm the WASM + fhEVM instance as soon as the user enters the app
    // shell, so it is ready (or nearly ready) by the time they reach /lp or /order.
    useFhevmInstance();

    useEffect(() => {
        if (!isConnected && !isConnecting) {
            router.replace("/");
        }
    }, [isConnected, isConnecting, router]);

    if (!isConnected) return null;

    return (
        <div className="bg-canvas min-h-dvh flex flex-col">
            <AppNav />
            <div className="flex-1">{children}</div>
        </div>
    );
}

"use client";

import React, { useEffect } from "react";
import { useAccount } from "wagmi";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
    const { isConnected, isConnecting } = useAccount();
    const router = useRouter();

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

"use client";

import React, { useState, useEffect } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";
import "@rainbow-me/rainbowkit/styles.css";
import { wagmiConfig } from "@/lib/wagmi";
import { useAccount } from "wagmi";
import { resetFhevmInstance } from "@/lib/fhevm";

const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 2, staleTime: 10_000 } },
});

// Reset the fhevm instance cache when the wallet account changes.
function FhevmResetOnAccountChange() {
    const { address } = useAccount();
    useEffect(() => {
        resetFhevmInstance();
    }, [address]);
    return null;
}

// Defer rendering until after hydration to avoid SSR/client mismatch with wagmi.
export function Providers({ children }: { children: React.ReactNode }) {
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);

    return (
        <WagmiProvider config={wagmiConfig}>
            <QueryClientProvider client={queryClient}>
                <RainbowKitProvider
                    theme={lightTheme({
                        accentColor: "#1C4532",
                        accentColorForeground: "#D8F3DC",
                        borderRadius: "medium",
                    })}
                >
                    <FhevmResetOnAccountChange />
                    {mounted ? children : null}
                </RainbowKitProvider>
            </QueryClientProvider>
        </WagmiProvider>
    );
}

"use client";

import { useState, useEffect } from "react";
import { useAccount } from "wagmi";

// Types imported at module level (no WASM init side-effect here).
import type { FhevmInstance } from "@zama-fhe/relayer-sdk/web";

// Module-level cache so the instance survives re-renders.
let _instance: FhevmInstance | null = null;
let _initPromise: Promise<FhevmInstance> | null = null;

async function getOrCreateInstance(): Promise<FhevmInstance> {
    if (_instance) return _instance;
    if (_initPromise) return _initPromise;

    _initPromise = (async () => {
        // Dynamic import keeps WASM out of the SSR bundle.
        const { initSDK, createInstance, SepoliaConfig } =
            await import("@zama-fhe/relayer-sdk/web");

        await initSDK();

        const provider = (window as any).ethereum;
        if (!provider) throw new Error("No injected wallet found (MetaMask required)");

        const inst = await createInstance({ ...SepoliaConfig, network: provider });
        _instance = inst;
        return inst;
    })();

    return _initPromise;
}

// Reset the cache when the user switches accounts or disconnects.
export function resetFhevmInstance() {
    _instance = null;
    _initPromise = null;
}

export type FhevmState =
    | { status: "idle" }
    | { status: "loading" }
    | { status: "ready"; instance: FhevmInstance }
    | { status: "error"; error: string };

export function useFhevmInstance(): FhevmState {
    const { address, isConnected } = useAccount();
    const [state, setState] = useState<FhevmState>({ status: "idle" });

    useEffect(() => {
        if (!isConnected || !address) {
            setState({ status: "idle" });
            return;
        }

        setState({ status: "loading" });

        let cancelled = false;
        getOrCreateInstance()
            .then((inst) => {
                if (!cancelled) setState({ status: "ready", instance: inst });
            })
            .catch((err) => {
                if (!cancelled)
                    setState({ status: "error", error: err.message ?? String(err) });
            });

        return () => { cancelled = true; };
    }, [isConnected, address]);

    return state;
}

// Utility: convert Uint8Array handle to the 0x hex string the SDK uses as a key.
export function handleToHex(handle: Uint8Array | string): `0x${string}` {
    if (typeof handle === "string") return handle as `0x${string}`;
    return ("0x" + Array.from(handle).map((b) => b.toString(16).padStart(2, "0")).join("")) as `0x${string}`;
}

"use client";

import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { http } from "wagmi";
import { sepolia } from "wagmi/chains";

const WC_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "";

if (!WC_PROJECT_ID) {
    // only injected wallets (MetaMask) work without a project ID.
    console.warn("[wagmi] NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID not set — WalletConnect disabled");
}

export const wagmiConfig = getDefaultConfig({
    appName: "Zarks",
    projectId: WC_PROJECT_ID || "00000000000000000000000000000000",
    chains: [sepolia],
    transports: {
        [sepolia.id]: http(
            `https://eth-sepolia.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_KEY ?? ""}`,
            { batch: true, retryCount: 3 }
        ),
    },
    ssr: true,
});

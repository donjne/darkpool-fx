/** @type {import('next').NextConfig} */
const nextConfig = {
    // COOP + credentialless COEP: required for SharedArrayBuffer (WASM threads).
    // credentialless (not require-corp) so RainbowKit cross-origin iframes load.
    async headers() {
        return [
            {
                source: "/(.*)",
                headers: [
                    { key: "Cross-Origin-Opener-Policy",   value: "same-origin" },
                    { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
                ],
            },
        ];
    },
    webpack(config) {
        config.experiments = { ...config.experiments, asyncWebAssembly: true };
        config.module = config.module || {};
        config.module.exprContextCritical = false;
        // Stub out optional native-only deps that MetaMask SDK + WalletConnect pull in.
        config.resolve = config.resolve || {};
        config.resolve.fallback = {
            ...config.resolve.fallback,
            "@react-native-async-storage/async-storage": false,
            "pino-pretty": false,
        };
        return config;
    },
};

export default nextConfig;

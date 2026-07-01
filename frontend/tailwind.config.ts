import type { Config } from "tailwindcss";

const config: Config = {
    content: ["./src/**/*.{ts,tsx}"],
    theme: {
        extend: {
            fontFamily: {
                display: ["var(--font-fraunces)", "Georgia", "serif"],
                sans:    ["var(--font-geist-sans)", "system-ui", "sans-serif"],
                mono:    ["var(--font-geist-mono)", "ui-monospace", "monospace"],
            },
            colors: {
                canvas: "#FAF7F0",
                ink: {
                    DEFAULT: "#1A1A1A",
                    muted:   "#6B6B6B",
                    faint:   "#F0EDE8",
                    border:  "#E8E4DE",
                },
                accent: {
                    DEFAULT: "#1C4532",
                    light:   "#2D6A4F",
                    fg:      "#D8F3DC",
                },
                pending: "#92400E",
                failure: "#7F1D1D",
                shield:  "#2D6A4F",
            },
            animation: {
                "chip-lock":   "chip-lock 6s ease-in-out infinite",
                "chip-reveal": "chip-reveal 6s ease-in-out infinite",
                "fade-in":     "fade-in 0.35s ease-out both",
                "slide-up":    "slide-up 0.35s ease-out both",
                "reveal-real": "reveal-real 0.4s ease-out both",
            },
            keyframes: {
                "chip-lock": {
                    "0%, 40%":   { opacity: "1", filter: "blur(0px)" },
                    "48%, 58%":  { opacity: "0", filter: "blur(6px)" },
                    "66%, 100%": { opacity: "0", filter: "blur(0px)" },
                },
                "chip-reveal": {
                    "0%, 40%":   { opacity: "0", filter: "blur(6px)" },
                    "48%, 58%":  { opacity: "1", filter: "blur(0px)" },
                    "66%, 100%": { opacity: "0", filter: "blur(0px)" },
                },
                "fade-in": {
                    from: { opacity: "0" },
                    to:   { opacity: "1" },
                },
                "slide-up": {
                    from: { opacity: "0", transform: "translateY(14px)" },
                    to:   { opacity: "1", transform: "translateY(0)" },
                },
                "reveal-real": {
                    from: { opacity: "0", filter: "blur(8px)", transform: "scale(0.97)" },
                    to:   { opacity: "1", filter: "blur(0px)", transform: "scale(1)" },
                },
            },
        },
    },
    plugins: [],
};

export default config;

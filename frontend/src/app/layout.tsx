import type { Metadata } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";

const fraunces = Fraunces({
    variable: "--font-fraunces",
    subsets:  ["latin"],
    display:  "swap",
    weight:   ["300", "400", "500", "700"],
    style:    ["normal", "italic"],
});
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
    title:       "Zarks | Encrypted FX",
    description: "Confidential stablecoin FX matching. Order sizes and LP inventory stay encrypted onchain via Zama fhEVM. Settlement uses real confidential transfers.",
    icons: {
        icon:     "/icon.png",
        shortcut: "/favicon.ico",
        apple:    "/icon.png",
    },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" className={`${fraunces.variable} ${geistSans.variable} ${geistMono.variable}`}>
            <body>
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}

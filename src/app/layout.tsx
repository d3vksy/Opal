import type { Metadata } from "next";
import localFont from "next/font/local";
import { themeScript } from "@/lib/theme";

import "./globals.css";
import { ThemeSync } from "./theme-sync";

const pretendard = localFont({
    src: "../../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
    variable: "--font-pretendard",
    display: "swap",
    weight: "45 920",
});

export const metadata: Metadata = {
    title: "Opal",
    description: "A notes app.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
    return (
        // The theme script sets data-theme before React hydrates.
        <html
            lang="en"
            className={`${pretendard.variable} h-full antialiased`}
            suppressHydrationWarning
        >
            <head>
                {/* Applies the saved theme before the first paint (S16). */}
                <script dangerouslySetInnerHTML={{ __html: themeScript }} />
            </head>
            <body className="flex min-h-full flex-col">
                <ThemeSync />
                {children}
            </body>
        </html>
    );
}

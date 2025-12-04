import "./globals.css";
import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import { SolanaProviders } from "./providers";

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Zcash × Solana Stable Notes",
  description: "Mint, transfer and redeem private zUSD notes.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <SolanaProviders>
        <body className={`${mono.className} bg-zinc-950 text-zinc-100`}>
          {children}
        </body>
      </SolanaProviders>
    </html>
  );
}

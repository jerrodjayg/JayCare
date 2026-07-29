import type { Metadata } from "next";
import { Barlow, Inter } from "next/font/google";
import "./globals.css";

// Self-hosted by next/font — no runtime request to fonts.googleapis.com,
// so no visitor of a healthcare page is exposed to a third-party font host.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Barlow has no variable build on Google Fonts, and the design system only
// ever uses it Bold, so a single static weight keeps the payload minimal.
// preload is off because every Barlow consumer sits below the fold — the hero
// deliberately stays Inter — so preloading it would compete with the LCP font.
const barlow = Barlow({
  subsets: ["latin"],
  weight: "700",
  variable: "--font-barlow",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "JayCare — Clear discharge summaries, sent securely to patients",
  description:
    "JayCare pulls the visit from your EHR, drafts a clear patient-friendly summary, and sends patients a secure link to review their care plan and ask follow-up questions.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${inter.variable} ${barlow.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}

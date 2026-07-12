import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JayCare — Clear discharge summaries, sent securely to patients",
  description:
    "JayCare pulls the visit from your EHR, drafts a clear patient-friendly summary, and sends patients a secure link to review their care plan and ask follow-up questions.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}

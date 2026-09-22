import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// This layout supplies metadata only. Every page authenticates and resolves
// organization memberships through getProviderContext() close to its data.
export default function ProviderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}

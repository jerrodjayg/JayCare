import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { EscalationDemo } from "./EscalationDemo";
import styles from "./demo.module.css";

export const metadata: Metadata = {
  title: "Follow-up demo | JayCare",
  description: "Explore synthetic follow-up questions and a mock staff inbox.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function DemoPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.wrap}>
          <Image src="/jaycare-logo-light.png" width={141} height={48} alt="JayCare" unoptimized />
          <span className={styles.badge}>Synthetic demo</span>
        </div>
      </header>
      <main className={styles.wrap}>
        <EscalationDemo />
      </main>
    </div>
  );
}

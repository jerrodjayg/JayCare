import Link from "next/link";
import styles from "./provider.module.css";

export default function ProviderNotFound() {
  return (
    <main className={styles.fallback}>
      <section className={styles.message}>
        <h1 className="h-xl">Page unavailable</h1>
        <p>
          This page isn’t available in your workspace. Return to your visits to
          continue.
        </p>
        <Link
          href="/provider/dashboard"
          className="btn btn-secondary"
          prefetch={false}
        >
          Back to visits
        </Link>
      </section>
    </main>
  );
}

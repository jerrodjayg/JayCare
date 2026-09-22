"use client";

import { signOutAction } from "@/app/auth/actions";
import styles from "./provider.module.css";

export default function ProviderError({
  unstable_retry,
}: {
  unstable_retry: () => void;
}) {
  return (
    <main className={styles.fallback}>
      <section className={styles.message}>
        <h1 className="h-xl">We couldn’t load your workspace</h1>
        <p>
          Please try again. If the problem continues, contact your organization
          administrator.
        </p>
        <div className={styles.errorActions}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={unstable_retry}
          >
            Try again
          </button>
          <form action={signOutAction}>
            <button type="submit" className="btn btn-ghost">
              Log out and sign in again
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

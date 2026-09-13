import styles from "./provider.module.css";

export default function ProviderLoading() {
  return (
    <main className={styles.fallback}>
      <div className={styles.message} role="status">
        <span className={styles.loadingMark} aria-hidden="true" />
        <p>Loading your workspace…</p>
      </div>
    </main>
  );
}

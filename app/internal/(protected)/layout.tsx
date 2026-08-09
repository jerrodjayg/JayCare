import Image from "next/image";

import { requireInternalAdmin } from "@/utils/supabase/dal";

import styles from "../internal.module.css";

const navigationItems = [
  { label: "Dashboard", icon: "home" },
  { label: "Summaries", icon: "document" },
  { label: "Discharges", icon: "back" },
  { label: "Messages", icon: "send" },
  { label: "Staff", icon: "people" },
  { label: "EHR Connections", icon: "link" },
  { label: "Organization", icon: "organization", active: true },
  { label: "Help & Support", icon: "help" },
] as const;

function NavigationIcon({ name }: { name: string }) {
  if (name === "home") {
    return <path d="M3 10.7 12 3l9 7.7V21h-6v-6H9v6H3V10.7Z" />;
  }
  if (name === "document") {
    return <path d="M6 3h12v18H6V3Zm3-1v4m6-4v4" />;
  }
  if (name === "back") {
    return <path d="M21 12H5m6-6-6 6 6 6M12 3a9 9 0 1 0 0 18" />;
  }
  if (name === "send") {
    return <path d="m3 11 18-8-8 18-2.4-7.6L3 11Zm7.6 2.4L21 3" />;
  }
  if (name === "people" || name === "organization") {
    return (
      <>
        <path d="M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-1a3 3 0 1 0 0-6" />
        <path d="M2 21v-3a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v3m1-8h1a5 5 0 0 1 5 5v3" />
      </>
    );
  }
  if (name === "link") {
    return <path d="m9 15 6-6m-8 9H6a4 4 0 0 1 0-8h3m6 4h3a4 4 0 0 0 0-8h-1" />;
  }
  return (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.8 9a2.4 2.4 0 1 1 3.2 2.3c-.7.3-1 .8-1 1.7m0 4h.01" />
    </>
  );
}

export default async function ProtectedInternalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireInternalAdmin();

  return (
    <div className={styles.internalShell}>
      <aside className={styles.sidebar} aria-label="Internal administration">
        <div className={styles.logoWrap}>
          <Image
            src="/jaycare-logo-light.png"
            alt="JayCare"
            width={164}
            height={53}
            priority
          />
        </div>
        <nav className={styles.sidebarNav} aria-label="Internal navigation">
          {navigationItems.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`${styles.navItem} ${"active" in item && item.active ? styles.navItemActive : ""}`}
              disabled
              aria-current={
                "active" in item && item.active ? "page" : undefined
              }
              title={`${item.label} navigation is not available yet`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <NavigationIcon name={item.icon} />
              </svg>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

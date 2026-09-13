import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { signOutAction } from "@/app/auth/actions";
import type { ProviderOrganization } from "@/utils/provider/types";
import styles from "@/app/provider/provider.module.css";

export function ProviderShell({
  email,
  organization,
  organizations = [],
  children,
}: {
  email: string;
  organization?: ProviderOrganization;
  organizations?: ProviderOrganization[];
  children: ReactNode;
}) {
  const dashboardHref = organization
    ? `/provider/dashboard?organization=${organization.id}`
    : "/provider/dashboard";

  return (
    <div className={styles.workspace}>
      <a className={styles.skipLink} href="#provider-content">
        Skip to content
      </a>
      <aside className={styles.sidebar}>
        <Link
          href={dashboardHref}
          className={styles.logo}
          aria-label="JayCare provider home"
          prefetch={false}
        >
          <Image
            src="/jaycare-logo-light.png"
            alt="JayCare"
            width={164}
            height={56}
            priority
          />
        </Link>
        <div className={styles.clinicCard}>
          <span className={styles.eyebrow}>Your organization</span>
          <p>{organization?.name ?? "Provider workspace"}</p>
          {organizations.length > 1 && (
            <details className={styles.organizationSwitch}>
              <summary>Switch organization</summary>
              <nav aria-label="Choose organization">
                {organizations.map((item) => (
                  <Link
                    href={`/provider/dashboard?organization=${item.id}`}
                    key={item.id}
                    aria-current={
                      organization?.id === item.id ? "true" : undefined
                    }
                    prefetch={false}
                  >
                    {item.name}
                  </Link>
                ))}
              </nav>
            </details>
          )}
        </div>
        <nav className={styles.navigation} aria-label="Provider navigation">
          <Link
            href={dashboardHref}
            className={styles.navigationItem}
            prefetch={false}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <rect x="4" y="4" width="16" height="17" rx="2" />
              <path d="M8 2v5m8-5v5M4 10h16M8 14h3m-3 3h7" />
            </svg>
            Patient visits
          </Link>
        </nav>
        <div className={styles.sidebarNote}>
          <span className={styles.eyebrow}>Care after the visit</span>
          <p>Visit notes and summaries, together in one place.</p>
        </div>
      </aside>
      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <span className={styles.workspaceLabel}>Provider workspace</span>
          <div className={styles.account}>
            <span className={styles.accountEmail}>{email}</span>
            <form action={signOutAction}>
              <button type="submit" className="btn btn-secondary">
                Log out
              </button>
            </form>
          </div>
        </header>
        <main id="provider-content" className={styles.content}>
          {children}
        </main>
      </div>
    </div>
  );
}

export function WorkspaceMessage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.message}>
      <span className={styles.messageIcon} aria-hidden="true">
        +
      </span>
      <h1 className="h-xl">{title}</h1>
      <div className={styles.messageBody}>{children}</div>
    </section>
  );
}

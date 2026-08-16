import type { Metadata } from "next";
import Image from "next/image";

import { InviteAcceptanceForm } from "@/components/invite/InviteAcceptanceForm";

import { acceptOrganizationInvite } from "./actions";
import { getOrganizationInviteDetails } from "./data";
import styles from "./invite.module.css";

export const metadata: Metadata = {
  title: "Join your organization | JayCare",
  description: "Accept your JayCare organization invitation.",
};

export default async function InviteAcceptancePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invite = await getOrganizationInviteDetails(token);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Image
            src="/jaycare-logo-light.png"
            alt="JayCare"
            width={164}
            height={53}
            priority
          />
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.inviteIntro}>
          <div className={styles.inviteIcon} aria-hidden="true">
            <svg viewBox="0 0 48 48" fill="none">
              <path d="M8 14h24v20H8V14Z" />
              <path d="m8 16 12 10 12-10" />
              <circle cx="37" cy="12" r="5" />
            </svg>
          </div>

          {invite ? (
            <>
              <h1>You&apos;re Invited to Join</h1>
              <p className={styles.organizationName}>{invite.organizationName}</p>
              <p className={styles.supportingText}>
                You&apos;ve been invited to join JayCare to help your organization
                improve patient care.
              </p>

              <div className={styles.emailCard}>
                <span>Invited email</span>
                <strong>{invite.recipientEmail}</strong>
              </div>

              <section className={styles.accountCard}>
                <h2>Create Your Account</h2>
                <InviteAcceptanceForm
                  action={acceptOrganizationInvite.bind(null, token)}
                />
              </section>
            </>
          ) : (
            <section className={styles.invalidCard}>
              <h1>Invitation unavailable</h1>
              <p>
                This invitation is invalid, expired, or has already been used.
              </p>
            </section>
          )}
        </section>
      </main>
    </div>
  );
}

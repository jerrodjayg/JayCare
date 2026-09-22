import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProviderShell } from "@/components/provider/ProviderShell";
import { StatusBadge } from "@/components/provider/StatusBadge";
import { getProviderContext } from "@/utils/provider/data";
import {
  formatVisitDate,
  initials,
  sourceTypeLabel,
} from "@/utils/provider/presentation";
import { getProviderVisit } from "@/utils/provider/queries";
import styles from "../../provider.module.css";

export const metadata: Metadata = { title: "Visit details — JayCare" };

export default async function ProviderVisitPage({
  params,
}: {
  params: Promise<{ visitId: string }>;
}) {
  const { email, organizations, client } = await getProviderContext();
  const { visitId } = await params;
  const visit = await getProviderVisit(client, organizations, visitId);
  // Malformed, missing, and inaccessible visits share the same response.
  if (!visit) notFound();
  const organization = organizations.find(
    (item) => item.id === visit.organizationId,
  )!;

  return (
    <ProviderShell
      email={email}
      organization={organization}
      organizations={organizations}
    >
      <Link
        href={`/provider/dashboard?organization=${organization.id}`}
        className={styles.backLink}
        prefetch={false}
      >
        <span aria-hidden="true">←</span> Back to visits
      </Link>
      <div className={styles.pageHeading}>
        <span className={styles.eyebrow}>Visit details</span>
        <h1>{visit.title}</h1>
        <p>
          <time dateTime={visit.visitDate}>
            {formatVisitDate(visit.visitDate)}
          </time>{" "}
          · {organization.name}
        </p>
      </div>
      <section
        className={styles.patientOverview}
        aria-label="Patient information"
      >
        <div className={styles.patientIdentity}>
          <span className={styles.largeAvatar} aria-hidden="true">
            {initials(visit.patientName)}
          </span>
          <div>
            <span className={styles.eyebrow}>Patient</span>
            <h2>{visit.patientName}</h2>
          </div>
        </div>
        <dl>
          <dt>Date of birth</dt>
          <dd>
            <time dateTime={visit.dateOfBirth}>
              {formatVisitDate(visit.dateOfBirth)}
            </time>
          </dd>
        </dl>
        <dl>
          <dt>Summary status</dt>
          <dd>
            <StatusBadge status={visit.summaryStatus} />
          </dd>
        </dl>
      </section>
      <div className={styles.detailGrid}>
        <section aria-labelledby="notes-heading">
          <div className={styles.sectionHeading}>
            <h2 id="notes-heading">Visit documentation</h2>
            <span>
              {visit.sources.length}{" "}
              {visit.sources.length === 1 ? "document" : "documents"}
            </span>
          </div>
          {visit.sources.length === 0 ? (
            <div className={styles.emptyCard}>
              <h3>No visit notes yet</h3>
              <p>There are no source documents saved for this visit.</p>
            </div>
          ) : (
            visit.sources.map((source) => (
              <details key={source.id} className={styles.sourceCard} open>
                <summary>{sourceTypeLabel(source.type)}</summary>
                <div className={styles.documentText}>{source.text}</div>
              </details>
            ))
          )}
        </section>
        <section aria-labelledby="summary-heading">
          <div className={styles.sectionHeading}>
            <h2 id="summary-heading">Visit summary</h2>
          </div>
          {visit.summary ? (
            <div className={styles.summaryCard}>
              <div className={styles.summaryHeader}>
                <StatusBadge status={visit.summaryStatus} />
                <span>Saved {formatVisitDate(visit.summary.generatedAt)}</span>
              </div>
              {!visit.summary.sentAt && (
                <p className={styles.draftNotice}>
                  This draft has not been sent to the patient.
                </p>
              )}
              <div className={styles.documentText}>{visit.summary.content}</div>
              {visit.summary.sentAt && (
                <p className={styles.summaryFooter}>
                  Sent {formatVisitDate(visit.summary.sentAt)}
                </p>
              )}
            </div>
          ) : (
            <div className={styles.emptyCard}>
              <span className={styles.documentIcon} aria-hidden="true">
                ≡
              </span>
              <h3>No summary saved</h3>
              <p>
                This visit’s documentation is available for your care team to
                review.
              </p>
            </div>
          )}
        </section>
      </div>
    </ProviderShell>
  );
}

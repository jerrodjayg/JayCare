import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ProviderShell,
  WorkspaceMessage,
} from "@/components/provider/ProviderShell";
import { VisitList } from "@/components/provider/VisitList";
import { getProviderContext } from "@/utils/provider/data";
import { isProviderId } from "@/utils/provider/presentation";
import { listProviderVisits } from "@/utils/provider/queries";
import styles from "../provider.module.css";

export const metadata: Metadata = {
  title: "Provider dashboard — JayCare",
};

export default async function ProviderDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ organization?: string | string[] }>;
}) {
  const { email, organizations, client } = await getProviderContext();
  const requestedOrganization = (await searchParams).organization;
  if (
    requestedOrganization !== undefined &&
    (typeof requestedOrganization !== "string" ||
      !isProviderId(requestedOrganization))
  ) {
    notFound();
  }

  if (organizations.length === 0) {
    return (
      <ProviderShell email={email}>
        <WorkspaceMessage title="Connect with your organization">
          <p>
            Your account is ready, but it isn’t connected to an organization
            yet.
          </p>
          <p>
            Open your organization’s invite link to join. If you haven’t
            received one, ask your organization administrator for help.
          </p>
        </WorkspaceMessage>
      </ProviderShell>
    );
  }

  // A supplied organization must be one of this user's current memberships.
  // Never silently fall back to another organization for an invalid selection.
  const organization = requestedOrganization
    ? organizations.find(
        (item) => item.id === requestedOrganization.toLowerCase(),
      )
    : organizations[0];
  if (!organization) notFound();
  const visits = await listProviderVisits(client, organization.id);

  return (
    <ProviderShell
      email={email}
      organization={organization}
      organizations={organizations}
    >
      <div className={styles.pageHeading}>
        <span className={styles.eyebrow}>Your care workspace</span>
        <h1>Visits at a glance</h1>
        <p>Review visit documentation and keep track of patient summaries.</p>
        <Link href="/provider/artifacts" prefetch={false}>Open my Epic imports →</Link>
      </div>
      <VisitList {...visits} />
    </ProviderShell>
  );
}

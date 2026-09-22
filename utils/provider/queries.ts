// Used only by the server data layer and local integration tests. Every query
// uses the signed-in caller's RLS-enforced client, never a privileged client.
import type { SupabaseClient } from "@supabase/supabase-js";

import { getSummaryStatus, isProviderId } from "./presentation.ts";
import type {
  ProviderOrganization,
  ProviderVisitDetail,
  ProviderVisitList,
} from "./types.ts";

export const VISIT_LIST_LIMIT = 100;

export class ProviderDataError extends Error {
  constructor() {
    // Upstream errors can contain query input. Only this generic error escapes.
    super("Unable to load the provider workspace.");
    this.name = "ProviderDataError";
  }
}

type PatientNameRow = { id: string; first_name: string; last_name: string };
type VisitRow = {
  id: string;
  organization_id: string;
  patient_id: string;
  visit_date: string;
  summary_title: string | null;
  patient: PatientNameRow;
};
type VisitDetailRow = VisitRow & {
  patient: PatientNameRow & { date_of_birth: string };
};

export async function listProviderOrganizations(
  client: SupabaseClient,
  userId: string,
): Promise<ProviderOrganization[]> {
  const { data, error } = await client
    .from("organization_members")
    .select(
      "organization:organizations!organization_members_organization_id_fkey!inner(id, name)",
    )
    .eq("user_id", userId)
    .overrideTypes<
      { organization: ProviderOrganization }[],
      { merge: false }
    >();

  if (error || !data) throw new ProviderDataError();
  return data
    .map((row) => row.organization)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listProviderVisits(
  client: SupabaseClient,
  organizationId: string,
): Promise<ProviderVisitList> {
  if (!isProviderId(organizationId)) throw new ProviderDataError();

  const { data, error } = await client
    .from("visits")
    .select(
      "id, organization_id, patient_id, visit_date, summary_title, patient:patients!visits_patient_fkey!inner(id, first_name, last_name)",
    )
    .eq("organization_id", organizationId)
    .order("visit_date", { ascending: false })
    .order("id", { ascending: true })
    .limit(VISIT_LIST_LIMIT + 1)
    .overrideTypes<VisitRow[], { merge: false }>();

  if (error || !data) throw new ProviderDataError();
  const rows = data.slice(0, VISIT_LIST_LIMIT);
  if (
    rows.some(
      (row) =>
        row.organization_id !== organizationId ||
        row.patient.id !== row.patient_id,
    )
  ) {
    throw new ProviderDataError();
  }
  if (rows.length === 0) return { visits: [], hasMore: false };

  // One bounded batch reads status only; clinical content stays off the list.
  const summaries = await client
    .from("summaries")
    .select("visit_id, sent_at")
    .eq("organization_id", organizationId)
    .in(
      "visit_id",
      rows.map((row) => row.id),
    )
    .overrideTypes<
      { visit_id: string; sent_at: string | null }[],
      { merge: false }
    >();
  if (summaries.error || !summaries.data) throw new ProviderDataError();
  const byVisit = new Map(
    summaries.data.map((summary) => [summary.visit_id, summary]),
  );

  return {
    hasMore: data.length > VISIT_LIST_LIMIT,
    visits: rows.map((row) => ({
      id: row.id,
      patientName: `${row.patient.first_name} ${row.patient.last_name}`,
      visitDate: row.visit_date,
      title: row.summary_title ?? "Patient visit",
      summaryStatus: getSummaryStatus(byVisit.get(row.id) ?? null),
    })),
  };
}

export async function getProviderVisit(
  client: SupabaseClient,
  organizations: ProviderOrganization[],
  rawVisitId: string,
): Promise<ProviderVisitDetail | null> {
  if (!isProviderId(rawVisitId) || organizations.length === 0) return null;
  const visitId = rawVisitId.toLowerCase();
  const organizationIds = organizations.map((organization) => organization.id);
  const { data: visit, error } = await client
    .from("visits")
    .select(
      "id, organization_id, patient_id, visit_date, summary_title, patient:patients!visits_patient_fkey!inner(id, first_name, last_name, date_of_birth)",
    )
    .eq("id", visitId)
    .in("organization_id", organizationIds)
    .maybeSingle()
    .overrideTypes<VisitDetailRow, { merge: false }>();

  if (error) throw new ProviderDataError();
  if (!visit) return null;
  if (
    visit.id !== visitId ||
    !organizationIds.includes(visit.organization_id) ||
    visit.patient.id !== visit.patient_id
  ) {
    throw new ProviderDataError();
  }

  // Derive the patient and clinic from the authorized visit, never from URL
  // input. Both reads also name all three scope IDs to separate repeated visits.
  const [sources, summary] = await Promise.all([
    client
      .from("visit_sources")
      .select("id, source_type, source_text")
      .eq("organization_id", visit.organization_id)
      .eq("patient_id", visit.patient_id)
      .eq("visit_id", visit.id)
      // RAG mirrors the saved summary here; display the original summary once.
      .neq("source_type", "visit_summary")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .overrideTypes<
        { id: string; source_type: string; source_text: string }[],
        { merge: false }
      >(),
    client
      .from("summaries")
      .select("content, generated_at, sent_at")
      .eq("organization_id", visit.organization_id)
      .eq("patient_id", visit.patient_id)
      .eq("visit_id", visit.id)
      .maybeSingle()
      .overrideTypes<
        { content: string; generated_at: string; sent_at: string | null },
        { merge: false }
      >(),
  ]);
  if (sources.error || !sources.data || summary.error)
    throw new ProviderDataError();

  return {
    id: visit.id,
    organizationId: visit.organization_id,
    patientName: `${visit.patient.first_name} ${visit.patient.last_name}`,
    dateOfBirth: visit.patient.date_of_birth,
    visitDate: visit.visit_date,
    title: visit.summary_title ?? "Patient visit",
    summaryStatus: getSummaryStatus(summary.data),
    sources: sources.data.map((source) => ({
      id: source.id,
      type: source.source_type,
      text: source.source_text,
    })),
    summary: summary.data
      ? {
          content: summary.data.content,
          generatedAt: summary.data.generated_at,
          sentAt: summary.data.sent_at,
        }
      : null,
  };
}

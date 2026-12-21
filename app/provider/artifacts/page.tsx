import Link from "next/link";
import { requireEpicAccess } from "@/utils/epic/access";
import { openArtifact } from "@/utils/artifacts/server";
import type { JayCareVisit } from "@/utils/epic/visit-types";
export default async function ArtifactsPage() {
  const { client, binding } = await requireEpicAccess();
  const { data, error } = await client.from("visit_artifacts").select("id,encrypted_snapshot,created_at,approved_at")
    .eq("owner_id", binding.userId).eq("connection_id", binding.connectionId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error("Unable to load imported visits");
  return <main className="auth-wrap"><section className="auth-card"><h1>My imported visits</h1><p>Latest 50 imports. Open JayCare from Epic to import a visit.</p>
    <ul>{data?.map(row => { const visit = openArtifact<JayCareVisit>(row.id, row.encrypted_snapshot); return <li key={row.id}><Link prefetch={false} href={`/provider/artifacts/${row.id}`}>{visit.patient.name} · {visit.encounter.date ?? "Date unavailable"} · {row.approved_at ? "Approved" : "Draft"}</Link></li>; })}</ul>
    {!data?.length && <p>No imported visits yet.</p>}<Link href="/provider/dashboard">Back to dashboard</Link>
  </section></main>;
}

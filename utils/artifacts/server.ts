import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { requireEpicAccess } from "@/utils/epic/access";
import { encryptSession, decryptSession } from "@/utils/epic/session-crypto";
import type { JayCareVisit } from "@/utils/epic/visit-types";
import { validateSummary } from "./summary";

function config() {
  const secret = process.env.ARTIFACT_ENCRYPTION_KEY;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) throw new Error("Artifact encryption is not configured");
  return { clientId: "jaycare-artifacts", clientSecret: secret, redirectUri: "artifact:v1" };
}
export const sealArtifact = (id: string, value: unknown, kind: "snapshot" | "summary" = "snapshot") => encryptSession(value, `${kind}:${id}`, config());
export const openArtifact = <T>(id: string, value: string, kind: "snapshot" | "summary" = "snapshot") => decryptSession<T>(value, `${kind}:${id}`, config());
export function artifactWriter() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}
export async function importArtifact(visit: JayCareVisit) {
  const { binding, client } = await requireEpicAccess();
  if (visit.dataScope !== "encounter" || !visit.encounter.id) throw new Error("A visit encounter is required to import");
  const key = createHash("sha256").update(JSON.stringify([visit.patient.id, visit.encounter.id, visit.lastRefreshedAt])).digest("hex");
  const existing = await client.from("visit_artifacts").select("id").eq("owner_id", binding.userId).eq("connection_id", binding.connectionId).eq("import_key", key).maybeSingle();
  if (existing.error) throw new Error("Artifact storage unavailable");
  if (existing.data) return existing.data.id as string;
  const id = randomUUID();
  const db = artifactWriter();
  const inserted = await db.from("visit_artifacts").insert({ id, owner_id: binding.userId, organization_id: binding.organizationId,
    connection_id: binding.connectionId, import_key: key, encrypted_snapshot: sealArtifact(id, visit) });
  if (inserted.error) {
    if (inserted.error.code === "23505") {
      const replay = await client.from("visit_artifacts").select("id").eq("owner_id", binding.userId).eq("connection_id", binding.connectionId).eq("import_key", key).single();
      if (replay.data) return replay.data.id as string;
    }
    throw new Error("Artifact could not be saved");
  }
  return id;
}
export async function getArtifact(id: string) {
  const { client, binding } = await requireEpicAccess();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Artifact unavailable");
  const { data, error } = await client.from("visit_artifacts").select("id,encrypted_snapshot,encrypted_summary,revision,approved_at")
    .eq("id", id).eq("owner_id", binding.userId).eq("connection_id", binding.connectionId).eq("organization_id", binding.organizationId).maybeSingle();
  if (error || !data) throw new Error("Artifact unavailable");
  return { client, binding, id: data.id as string, visit: openArtifact<JayCareVisit>(id, data.encrypted_snapshot),
    summary: data.encrypted_summary ? validateSummary(openArtifact<unknown>(id, data.encrypted_summary, "summary")) : null,
    revision: data.revision as number, approvedAt: data.approved_at as string | null };
}

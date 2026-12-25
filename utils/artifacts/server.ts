import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { requireEpicAccess, sameBinding } from "@/utils/epic/access";
import { encryptSession, decryptSession } from "@/utils/epic/session-crypto";
import type { JayCareVisit } from "@/utils/epic/visit-types";
import { getBoundImportVisit } from "@/utils/epic/visit-service";
import { getConfig } from "@/utils/epic/server";
import { signImport } from "./import-proof";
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
export async function importArtifact(sessionId: string) {
  const { visit, session, occurrenceId } = await getBoundImportVisit(sessionId);
  const { binding, client } = await requireEpicAccess();
  if (!sameBinding(session.binding, binding) || visit.dataScope !== "encounter" ||
      !occurrenceId || !visit.patient.id || !visit.encounter.id || visit.encounter.id !== session.encounterId || visit.patient.id !== session.patientId) {
    throw new Error("Encounter import unavailable");
  }
  const id = randomUUID();
  const snapshot = sealArtifact(id, visit);
  const request = signImport({
    actor: binding.userId, organization: binding.organizationId, connection: binding.connectionId,
    artifact: id, clientId: getConfig().clientId, issuer: session.issuer,
    occurrenceId, visit,
    snapshot, expires: Math.min(Math.floor(Date.now() / 1000) + 60, Math.floor(session.expiresAt / 1000)),
  }, {
    keyId: process.env.EPIC_IMPORT_KEY_ID, signing: process.env.EPIC_IMPORT_SIGNING_KEY,
    artifact: process.env.ARTIFACT_ENCRYPTION_KEY, ring: process.env.EPIC_IMPORT_DIGEST_KEYS,
    demographics: process.env.EPIC_DEMOGRAPHICS_KEY, version: process.env.EPIC_DEMOGRAPHICS_VERSION,
  });
  const { data, error } = await client.rpc("import_epic_artifact_v2", request);
  if (error || typeof data !== "string") throw new Error("Artifact could not be saved");
  return data;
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

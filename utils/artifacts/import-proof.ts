import { createHash, createHmac, randomUUID } from "node:crypto";
import { encryptSession } from "../epic/session-crypto.ts";
import { stableJson } from "../epic/normalize.ts";
import type { JayCareVisit } from "../epic/visit-types.ts";

type ImportInput = {
  actor: string; organization: string; connection: string; artifact: string;
  clientId: string; issuer: string; occurrenceId: string; snapshot: string; expires: number;
  visit: JayCareVisit;
};
type Keys = Record<"keyId" | "signing" | "artifact" | "ring" | "demographics" | "version", string | undefined>;

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const mac = (key: string, value: string) => createHmac("sha256", Buffer.from(key, "hex")).update(value).digest("hex");
const version = (v: unknown) => typeof v === "string" && /^[1-9]\d{0,8}$/.test(v);
function unavailable(): never { throw new Error("Epic import unavailable"); }

function readKeys(keys: Keys) {
  const used = new Set<string>();
  function read(value: unknown) {
    if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value) || used.has(value.toLowerCase())) unavailable();
    used.add(value.toLowerCase());
    return value.toLowerCase();
  }
  const { keyId } = keys;
  if (!keyId || !/^[a-z0-9_-]{1,48}$/.test(keyId) || !version(keys.version)) unavailable();
  read(keys.artifact);
  const signing = read(keys.signing), demographics = read(keys.demographics);
  try {
    const ring = JSON.parse(keys.ring ?? "");
    const entries = Object.entries(ring);
    if (Array.isArray(ring) || entries.length < 1 || entries.length > 2) unavailable();
    const pairs = entries.map(([id, pair]) => {
      if (!version(id) || !pair || typeof pair !== "object" || !("lookup" in pair && "content" in pair)) unavailable();
      return { id, lookup: read(pair.lookup), content: read(pair.content) };
    });
    return { keyId, signing, demographics, pairs, encryptionVersion: Number(keys.version) };
  } catch { return unavailable(); }
}

// Parallel requests finish in arbitrary order. Only issue labels form an unordered set.
function canonical(visit: JayCareVisit) {
  const evidence: Partial<JayCareVisit> = { ...visit };
  delete evidence.lastRefreshedAt;
  delete evidence.pulledAt;
  evidence.issues = [...visit.issues].sort((a,b) => {
    const left = JSON.stringify([a.resource,a.code]), right = JSON.stringify([b.resource,b.code]);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  return stableJson(evidence);
}

function visitDate(period?: string) {
  const start = period?.split(" / ")[0];
  if (!start || !/^(?!0000)\d{4}-\d{2}-\d{2}(?:T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?$/.test(start)
      || !Number.isFinite(Date.parse(start))) return null;
  const date = start.slice(0, 10);
  return new Date(date).toISOString().startsWith(date) ? date : null;
}

// Only the server-side artifact service supplies the verified pull and keys.
export function signImport(input: ImportInput, keys: Keys) {
  const { visit, snapshot, actor, organization, connection, artifact, clientId, occurrenceId, expires } = input;
  const { patient, encounter } = visit;
  if (!input.occurrenceId || !patient.id || !encounter.id || visit.dataScope !== "encounter" ||
      Buffer.byteLength(snapshot) > 16777216 || Buffer.byteLength(input.clientId) > 1024) unavailable();
  const { keyId, signing, demographics, encryptionVersion, pairs } = readKeys(keys);
  const scope = [input.organization.toLowerCase(), input.connection.toLowerCase()];
  if (!scope.every(id => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))) unavailable();
  const patientId = randomUUID(), visitId = randomUUID(), schema = 1;
  const encrypted = encryptSession({
    name: patient.name === "Not provided" ? undefined : patient.name,
    birthDate: patient.birthDate, gender: patient.gender,
  }, JSON.stringify([scope[0], patientId, encryptionVersion]), {
    clientId: "jaycare-demographics", clientSecret: demographics, redirectUri: "patient:v1",
  });
  const evidence = JSON.stringify([...scope, "evidence", schema, canonical(visit)]);
  const versions = Object.fromEntries(pairs.map(({ id, lookup, content }) => [id, {
    fingerprint: digest(JSON.stringify(["jaycare.import", id, lookup, content])),
    patient: mac(lookup, JSON.stringify([...scope, "Patient", patient.id])),
    encounter: mac(lookup, JSON.stringify([...scope, "Encounter", encounter.id])),
    content: mac(content, evidence),
  }]));
  const payload = JSON.stringify({ actor, organization, connection, artifact, clientId, occurrenceId, expires,
    issuer: input.issuer.replace(/\/+$/, ""), patientId, visitId,
    schema, versions, date: visitDate(encounter.date), encrypted, encryptionVersion, snapshotHash: digest(snapshot) });
  if (Buffer.byteLength(payload) > 65536) unavailable();
  return { p_key_id: keyId, p_payload: payload, p_snapshot: snapshot,
    p_signature: mac(signing, "jaycare.epic.import.v2|" + keyId + "|" + payload) };
}

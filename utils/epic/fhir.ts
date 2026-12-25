// Node-only adapter, exposed to the application through visit-service.ts (server-only).
import { EpicError, validateIssuer, type EpicSession } from "./smart.ts";
import { list, obj, str, type FhirResource, type VisitResources } from "./normalize.ts";
import type { VisitIssue } from "./visit-types.ts";

export function referencePath(reference: unknown, issuer: string): string | undefined {
  const raw = str(reference);
  if (!raw) return undefined;
  const base = `${issuer.replace(/\/$/, "")}/`;
  const path = raw.startsWith(base) ? raw.slice(base.length) : raw;
  return /^[A-Za-z]+\/[A-Za-z0-9.-]{1,64}$/.test(path) ? path : undefined;
}
export async function fetchVisitResources(session: EpicSession, fetcher: typeof fetch = fetch) {
  const base = `${validateIssuer(session.issuer).replace(/\/$/, "")}/`;
  if (session.expiresAt <= Date.now()) throw new EpicError("Epic session expired. Relaunch JayCare from Epic.", 401);
  const deadline = AbortSignal.timeout(45000);
  const issues: VisitIssue[] = [];
  const issue = (resource: string, code: VisitIssue["code"]) => {
    if (!issues.some(i => i.resource === resource && i.code === code)) issues.push({ resource, code });
  };
  const reads = new Map<string, Promise<FhirResource>>();
  async function request(url: string): Promise<FhirResource> {
    const parsed = new URL(url);
    if (!url.startsWith(base) || parsed.username || parsed.password || parsed.hash || parsed.origin !== new URL(base).origin) {
      throw new EpicError("Epic returned an unsafe resource link.", 502);
    }
    try {
      const response = await fetcher(url, { headers: { Authorization: `Bearer ${session.accessToken}`, Accept: "application/fhir+json" },
        cache: "no-store", redirect: "error", signal: AbortSignal.any([deadline, AbortSignal.timeout(15000)]) });
      if (response.status === 401) throw new EpicError("Epic session expired. Relaunch JayCare from Epic.", 401);
      if (!response.ok) throw new EpicError("An Epic resource is unavailable.", 502);
      const resource = obj(await response.json());
      if (!str(resource.resourceType) || resource.resourceType === "OperationOutcome") throw new EpicError("Epic returned an invalid resource.", 502);
      return resource;
    } catch (error) {
      if (error instanceof EpicError) throw error;
      throw new EpicError("Unable to retrieve Epic visit data.", 502);
    }
  }
  const read = (path: string) => {
    if (!reads.has(path)) reads.set(path, request(base + path).then(r => {
      if (`${r.resourceType}/${r.id}` !== path) throw new EpicError("Epic returned an unexpected resource.", 502);
      return r;
    }));
    return reads.get(path)!;
  };
  const belongs = (r: FhirResource, encounter = false) => {
    const patient = referencePath(obj(r.subject ?? r.patient).reference, session.issuer);
    if (patient !== `Patient/${session.patientId}`) return false;
    return !encounter || referencePath(obj(r.encounter).reference, session.issuer) === `Encounter/${session.encounterId}`;
  };
  async function optional<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
    try { return await fn(); } catch (error) {
      if (error instanceof EpicError && error.status === 401) throw error;
      issue(label, "unavailable");
      // Fixed labels only. No IDs, URLs, upstream errors, or resource bodies.
      console.warn("Epic visit source unavailable", { resource: label });
      return fallback;
    }
  }
  async function search(type: string, params: Record<string, string>, label: string, encounter = !!session.encounterId) {
    const collected = new Map<string, FhirResource>();
    let url: string | undefined = `${base}${type}?${new URLSearchParams({ patient: session.patientId, ...params })}`;
    const visited = new Set<string>();
    while (url) {
      if (visited.has(url) || visited.size >= 10) { issue(label, "incomplete"); break; }
      visited.add(url);
      const bundle = await request(url);
      if (bundle.resourceType !== "Bundle" || bundle.type !== "searchset") throw new EpicError("Epic returned an invalid search response.", 502);
      for (const entry of list(bundle.entry)) {
        const r = obj(entry.resource);
        if (r.resourceType === "OperationOutcome") {
          // Epic's no-results informational outcome is not a source failure.
          if (list(r.issue).some(i => ["warning", "error", "fatal"].includes(String(i.severity)) &&
            !(i.severity === "warning" && list(obj(i.details).coding).some(c => c.code === "4101")))) issue(label, "incomplete");
        } else if (r.resourceType === type) {
          if (!belongs(r, encounter)) { issue(label, "unlinked"); continue; }
          collected.set(str(r.id) ?? JSON.stringify(r), r);
        }
      }
      const next = str(list(bundle.link).find(l => l.relation === "next")?.url);
      url = next ? new URL(next, url).href : undefined;
    }
    return [...collected.values()];
  }
  const patient = await read(`Patient/${session.patientId}`);
  let encounter: FhirResource | undefined;
  if (session.encounterId) {
    encounter = await read(`Encounter/${session.encounterId}`);
    const expected = `Patient/${session.patientId}`;
    if (referencePath(obj(encounter.subject).reference, session.issuer) !== expected ||
        (encounter.patient !== undefined && referencePath(obj(encounter.patient).reference, session.issuer) !== expected)) {
      throw new EpicError("Epic encounter does not match the launched patient.", 502);
    }
  } else issue("Encounter", "missing-encounter");
  const data: VisitResources = { patient, encounter, reasons: [], diagnoses: [], medications: [], allergies: [], vitals: [], reports: [],
    resultObservations: [], procedures: [], plans: [], orders: [] };
  data.allergies = await optional("AllergyIntolerance", () => search("AllergyIntolerance", {}, "AllergyIntolerance", false), []);
  // Never guess the current encounter from the latest historical encounter.
  // A patient-only launch remains explicitly patient-scoped, never labeled as a current visit.
  const enc: Record<string, string> = session.encounterId ? { encounter: session.encounterId } : {};
  const specs = [
    ["reasons", "Condition", { ...enc, category: "reason-for-visit" }],
    ["diagnoses", "Condition", { ...enc, category: "encounter-diagnosis" }],
    ["medications", "MedicationRequest", enc],
    ["vitals", "Observation", { ...enc, category: "vital-signs" }],
    ["reports", "DiagnosticReport", enc],
    ["procedures", "Procedure", enc],
    ["plans", "CarePlan", { ...enc, category: "734163000" }],
    ["orders", "ServiceRequest", enc],
  ] as const;
  // Bounded concurrency; each resource family is fetched once per explicit pull.
  for (let i = 0; i < specs.length; i += 4) {
    await Promise.all(specs.slice(i, i + 4).map(async ([key, type, params]) => {
      data[key] = await optional(key, () => search(type, params, key), []);
    }));
  }
  // Encounter-linked reason/diagnosis references also cover read-only registrations.
  for (const [refs, key] of [[list(encounter?.reasonReference), "reasons"],
    [list(encounter?.diagnosis).map(d => obj(d.condition)), "diagnoses"]] as const) {
    if (refs.length > 100) issue(key, "incomplete");
    for (const ref of refs.slice(0, 100)) {
      const path = referencePath(ref.reference, session.issuer);
      if (!path?.startsWith("Condition/") || data[key].some(r => `Condition/${r.id}` === path)) continue;
      const r = await optional(key, () => read(path), undefined);
      if (r && belongs(r) && (!session.encounterId || !r.encounter || belongs(r, true))) data[key].push(r);
      else if (r) issue(key, "unlinked");
    }
  }
  const observations = new Map<string, FhirResource>();
  const paths = new Set<string>();
  for (const report of data.reports) {
    for (const ref of list(report.result)) {
      const raw = str(ref.reference);
      if (raw?.startsWith("#")) {
        const contained = list(report.contained).find(r => r.resourceType === "Observation" && `#${r.id}` === raw);
        if (contained && (!contained.subject || belongs(contained)) &&
            (!session.encounterId || !contained.encounter || belongs(contained, true))) observations.set(`${report.id}/${raw}`, contained);
        else issue("DiagnosticReport.result", "incomplete");
      } else {
        const path = referencePath(raw, session.issuer);
        if (path?.startsWith("Observation/")) paths.add(path);
        else issue("DiagnosticReport.result", "incomplete");
      }
    }
  }
  const queue = [...paths];
  for (let i = 0; i < queue.length && i < 100; i++) {
    const path = queue[i];
    const r = await optional("DiagnosticReport.result", () => read(path), undefined);
    // A report may link a result without its own encounter, but never another patient/encounter.
    if (r && belongs(r) && (!session.encounterId || !r.encounter || belongs(r, true))) {
      observations.set(path, r);
      for (const member of list(r.hasMember)) {
        const memberPath = referencePath(member.reference, session.issuer);
        if (memberPath?.startsWith("Observation/") && !paths.has(memberPath)) {
          paths.add(memberPath); queue.push(memberPath);
        } else if (!memberPath) issue("DiagnosticReport.result", "incomplete");
      }
    }
    else if (r) issue("DiagnosticReport.result", "unlinked");
  }
  if (queue.length > 100) issue("DiagnosticReport.result", "incomplete");
  data.resultObservations = [...observations.values()];
  // Epic exposes Referral.Read, not Referral.Search. Follow supplied resource references.
  const referralPaths = new Set(session.referralReferences ?? []);
  for (const plan of data.plans) for (const activity of list(plan.activity)) {
    const path = referencePath(obj(activity.reference).reference, session.issuer);
    if (path?.startsWith("ServiceRequest/")) referralPaths.add(path);
  }
  for (const order of data.orders) for (const ref of [...list(order.basedOn), ...list(order.replaces)]) {
    const path = referencePath(ref.reference, session.issuer);
    if (path?.startsWith("ServiceRequest/")) referralPaths.add(path);
  }
  if (!referralPaths.size) issue("ServiceRequest.referral", "reference-required");
  if (referralPaths.size > 100) issue("ServiceRequest.referral", "incomplete");
  for (const path of [...referralPaths].slice(0, 100)) {
    if (!referencePath(path, session.issuer)?.startsWith("ServiceRequest/")) continue;
    if (data.orders.some(r => `ServiceRequest/${r.id}` === path)) continue;
    const r = await optional("ServiceRequest.referral", () => read(path), undefined);
    if (r && belongs(r) && (!session.encounterId || !r.encounter || belongs(r, true))) data.orders.push(r);
    else if (r) issue("ServiceRequest.referral", "unlinked");
  }
  return { data, issues };
}

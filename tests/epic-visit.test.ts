import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { signImport } from "../utils/artifacts/import-proof.ts";
import { normalizeVisit, type VisitResources } from "../utils/epic/normalize.ts";
import { fetchVisitResources, referencePath } from "../utils/epic/fhir.ts";
import { loadVisit, type StoredVisitSession, type VisitStore } from "../utils/epic/visit-service-core.ts";
import { encryptSession, decryptSession, sessionHash } from "../utils/epic/session-crypto.ts";
import { EpicError, SANDBOX_ISSUER, type EpicSession } from "../utils/epic/smart.ts";

const instant = "2026-09-18T15:00:00-04:00";
const session = (): EpicSession => ({ issuer: SANDBOX_ISSUER, patientId: "p1", encounterId: "e1", accessToken: "private-token", expiresAt: Date.now() + 600000 });
const patient = { resourceType: "Patient", id: "p1", name: [{ text: "Synthetic Patient" }] };
const subject = { reference: "Patient/p1" }, encounter = { reference: "Encounter/e1" };
const fixture = (): VisitResources => ({ patient, encounter: { id: "e1", status: "finished", period: { start: instant } },
  reasons: [], diagnoses: [], medications: [], allergies: [], vitals: [], reports: [], resultObservations: [], procedures: [], plans: [], orders: [] });
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
const bundle = (resources: unknown[] = [], link: unknown[] = []) => json({ resourceType: "Bundle", type: "searchset", entry: resources.map(resource => ({ resource })), link });
function fakeEpic(calls: string[] = []): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input)); calls.push(url.href);
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer private-token");
    if (url.pathname.endsWith("Patient/p1")) return json(patient);
    if (url.pathname.endsWith("Encounter/e1")) return json({ resourceType: "Encounter", id: "e1", subject });
    assert.equal(url.searchParams.get("patient"), "p1");
    if (!url.pathname.endsWith("AllergyIntolerance")) assert.equal(url.searchParams.get("encounter"), "e1");
    return bundle();
  };
}

test("missing optional fields yield clean empty sections, never fabricated clinical values", () => {
  const visit = normalizeVisit(fixture(), instant);
  assert.equal(visit.patient.name, "Synthetic Patient");
  assert.equal(visit.patient.birthDate, undefined);
  assert.deepEqual(visit.medications, []);
  assert.deepEqual(visit.results, []);
  assert.equal(visit.pulledAt, instant);
  assert.equal(visit.lastRefreshedAt, instant);
});

test("normalization preserves exact medication instructions, multiple doses, ranges and structured frequencies", () => {
  const data = fixture();
  data.medications = [{ id: "rx1", medicationReference: { reference: "#m" }, contained: [{ resourceType: "Medication", id: "m", code: { text: "Exact Drug 5 mg/5 mL" } }], status: "active",
    dosageInstruction: [{ text: "Take 2.5 mL every 6 hours PRN pain.", timing: { repeat: { frequency: 1, period: 6, periodUnit: "h" } },
      route: { text: "Oral" }, doseAndRate: [{ doseQuantity: { value: 2.5, unit: "mL" } }] },
    { doseAndRate: [{ doseRange: { low: { value: 1, unit: "mL" }, high: { value: 2, unit: "mL" } } }], timing: { code: { text: "as prescribed" } } }] }];
  const meds = normalizeVisit(data, instant).medications;
  assert.equal(meds.length, 2);
  assert.equal(meds[0].name, "Exact Drug 5 mg/5 mL");
  assert.equal(meds[0].dose, "2.5 mL");
  assert.equal(meds[0].instructions, "Take 2.5 mL every 6 hours PRN pain.");
  assert.equal(meds[0].frequency, '{"repeat":{"frequency":1,"period":6,"periodUnit":"h"}}');
  assert.equal(meds[1].dose, "low: 1 mL; high: 2 mL");
});

test("vital components and report observations preserve zero, comparators, units, dates, interpretation and false", () => {
  const data = fixture();
  data.vitals = [{ code: { text: "Blood pressure" }, effectiveDateTime: instant, component: [
    { code: { text: "Systolic" }, valueQuantity: { value: 120, unit: "mmHg" } },
    { code: { text: "Diastolic" }, valueQuantity: { value: 80, unit: "mmHg" } }] }];
  data.resultObservations = [{ code: { text: "Exact assay" }, valueQuantity: { comparator: "<", value: 0, unit: "mg/dL" },
    effectiveDateTime: instant, interpretation: [{ coding: [{ code: "L", display: "Low" }] }] }, { code: { text: "Detected" }, valueBoolean: false }];
  const visit = normalizeVisit(data, instant);
  assert.deepEqual(visit.vitals.map(v => v.value), ["120", "80"]);
  assert.equal(visit.results[0].value, "<0"); assert.equal(visit.results[0].unit, "mg/dL");
  assert.equal(visit.results[0].date, instant); assert.equal(visit.results[0].interpretation, "Low");
  assert.equal(visit.results[1].value, "false");
});

test("diagnoses, reasons, allergies, procedures, plans and referrals map without paraphrasing", () => {
  const data = fixture();
  data.reasons = [{ code: { text: "Exact reason" } }];
  data.diagnoses = [{ id: "c", code: { coding: [{ code: "R50.9", display: "Fever, unspecified" }] } }];
  data.allergies = [{ code: { text: "Drug A" }, reaction: [{ manifestation: [{ text: "Rash" }, { text: "Wheezing" }] }] }];
  data.procedures = [{ code: { text: "Exact procedure" }, performedDateTime: instant, status: "completed" }];
  data.plans = [{ title: "Exact plan", description: "Exact description", status: "active" }];
  data.orders = [{ code: { text: "Exact referral" }, category: [{ text: "Referral" }], status: "active" }];
  const v = normalizeVisit(data, instant);
  assert.deepEqual(v.reasonForVisit, ["Exact reason"]); assert.equal(v.diagnoses[0].code, "R50.9");
  assert.equal(v.allergies[0].reaction, "Rash; Wheezing"); assert.equal(v.procedures[0].date, instant);
  assert.equal(v.carePlan[0].description, "Exact description"); assert.equal(v.referralsAndOrders[0].type, "Referral");
});

test("searches paginate, de-duplicate IDs, reject other patients and encounters even when Epic ignores filters", async () => {
  const normal = fakeEpic(); let pages = 0;
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("MedicationRequest")) {
      pages++;
      const rx = { resourceType: "MedicationRequest", id: "rx", subject, encounter, medicationCodeableConcept: { text: "A" } };
      return pages === 1 ? bundle([rx, { ...rx, id: "wrong-patient", subject: { reference: "Patient/other" } },
        { ...rx, id: "wrong-encounter", encounter: { reference: "Encounter/other" } }], [{ relation: "next", url: `${url}&page=2` }]) : bundle([rx]);
    }
    return normal(input, init);
  };
  const { data, issues } = await fetchVisitResources(session(), fetcher);
  assert.equal(data.medications.length, 1); assert.equal(pages, 2);
  assert.ok(issues.some(i => i.code === "unlinked"));
});

test("external pagination cannot receive credentials; source errors expose only fixed issue codes", async () => {
  const normal = fakeEpic();
  const { issues } = await fetchVisitResources(session(), async (input, init) => {
    assert.ok(String(input).startsWith(SANDBOX_ISSUER));
    if (String(input).includes("MedicationRequest?")) return bundle([], [{ relation: "next", url: "https://evil.example/steal" }]);
    return normal(input, init);
  });
  assert.ok(issues.some(i => i.resource === "medications" && i.code === "unavailable"));
  assert.equal(referencePath("https://evil.example/Observation/1", SANDBOX_ISSUER), undefined);
});

test("Epic no-results warning stays empty while other upstream warnings mark incompleteness", async () => {
  const normal = fakeEpic();
  for (const code of ["4101", "4119"]) {
    const { issues } = await fetchVisitResources(session(), async (input, init) => String(input).includes("MedicationRequest?") ?
      bundle([{ resourceType: "OperationOutcome", issue: [{ severity: "warning", details: { coding: [{ code }] } }] }]) : normal(input, init));
    assert.equal(issues.some(i => i.resource === "medications" && i.code === "incomplete"), code === "4119");
  }
});

test("report references are read once and checked against patient identity", async () => {
  const normal = fakeEpic(); let reads = 0;
  const { data } = await fetchVisitResources(session(), async (input, init) => {
    const url = String(input);
    if (url.includes("DiagnosticReport?")) return bundle([{ resourceType: "DiagnosticReport", id: "r", subject, encounter,
      result: [{ reference: "Observation/lab" }, { reference: "Observation/lab" }] }]);
    if (url.endsWith("Observation/lab")) { reads++; return json({ resourceType: "Observation", id: "lab", subject, valueString: "Exact" }); }
    return normal(input, init);
  });
  assert.equal(reads, 1); assert.equal(data.resultObservations[0].valueString, "Exact");
});

test("referrals follow launch references and remain subject-checked", async () => {
  const normal = fakeEpic();
  const { data, issues } = await fetchVisitResources({ ...session(), referralReferences: ["ServiceRequest/ref"] }, async (input, init) => {
    if (String(input).endsWith("ServiceRequest/ref")) return json({ resourceType: "ServiceRequest", id: "ref", subject,
      code: { text: "Exact referral" }, category: [{ text: "Referral" }] });
    return normal(input, init);
  });
  assert.equal(data.orders.length, 1);
  assert.equal(issues.some(i => i.code === "reference-required"), false);
});

test("result panel members resolve once even with cyclic references", async () => {
  const normal = fakeEpic(); let reads = 0;
  const { data } = await fetchVisitResources(session(), async (input, init) => {
    if (String(input).includes("DiagnosticReport?")) return bundle([{ resourceType: "DiagnosticReport", id: "r", subject, encounter,
      result: [{ reference: "Observation/panel" }] }]);
    if (String(input).endsWith("Observation/panel")) { reads++; return json({ resourceType: "Observation", id: "panel", subject,
      hasMember: [{ reference: "Observation/result" }] }); }
    if (String(input).endsWith("Observation/result")) { reads++; return json({ resourceType: "Observation", id: "result", subject,
      valueString: "Exact", hasMember: [{ reference: "Observation/panel" }] }); }
    return normal(input, init);
  });
  assert.equal(reads, 2); assert.equal(data.resultObservations.length, 2);
});

test("missing encounter remains explicit and never guesses a historical visit", async () => {
  const calls: string[] = [];
  const { data, issues } = await fetchVisitResources({ ...session(), encounterId: undefined }, async input => {
    const url = new URL(String(input)); calls.push(url.href);
    if (url.pathname.endsWith("Patient/p1")) return json(patient);
    assert.equal(url.searchParams.get("patient"), "p1");
    assert.equal(url.searchParams.has("encounter"), false);
    return bundle();
  });
  assert.equal(data.encounter, undefined);
  assert.ok(issues.some(i => i.code === "missing-encounter"));
  assert.equal(calls.length, 10);
  assert.equal(normalizeVisit(data, instant).dataScope, "patient");
});

test("401 or encounter identity mismatch aborts rather than producing a misleading empty visit", async () => {
  await assert.rejects(fetchVisitResources(session(), async () => json({}, 401)), (e: EpicError) => e.status === 401);
  const normal = fakeEpic();
  await assert.rejects(fetchVisitResources(session(), async (input, init) => String(input).endsWith("Encounter/e1") ?
    json({ resourceType: "Encounter", id: "e1", subject: { reference: "Patient/other" } }) : normal(input, init)), /does not match/);
});

function memoryStore(): VisitStore & { value: StoredVisitSession } {
  let locked = false;
  return { value: { session: session() }, async load() { return structuredClone(this.value); },
    async lock() { if (locked) throw new EpicError("Already pulling", 409); locked = true; return "lock"; },
    async save(_id, _lock, value) { this.value = value; }, async unlock() { locked = false; } };
}
test("initial load is cached, explicit refresh preserves pulledAt, failed refresh preserves the snapshot", async () => {
  const store = memoryStore(), calls: string[] = [], fetcher = fakeEpic(calls);
  const first = await loadVisit("id", false, store, fetcher), count = calls.length;
  assert.equal(first.pulledAt, first.lastRefreshedAt);
  const occurrence = store.value.occurrenceId;
  assert.ok(occurrence);
  await loadVisit("id", false, store, fetcher); assert.equal(calls.length, count);
  assert.equal(store.value.occurrenceId, occurrence);
  store.value.visit!.pulledAt = "2020-01-01T00:00:00.000Z";
  store.value.visit!.lastRefreshedAt = "2020-01-01T00:00:00.000Z";
  const refreshed = await loadVisit("id", true, store, fetcher);
  const updated = store.value.occurrenceId;
  assert.ok(updated && updated !== occurrence);
  assert.equal(calls.length, count * 2); assert.equal(refreshed.pulledAt, "2020-01-01T00:00:00.000Z");
  assert.notEqual(refreshed.lastRefreshedAt, refreshed.pulledAt);
  await assert.rejects(loadVisit("id", true, store, async (input, init) => String(input).includes("MedicationRequest?") ? json({}, 403) : fetcher(input, init)), /incomplete/);
  assert.deepEqual(store.value.visit, refreshed);
  assert.equal(store.value.occurrenceId, updated);
});

test("encounter requires an explicit matching subject without conflicting patient references", async () => {
  for (const links of [{patient:subject},{subject,patient:{reference:"Patient/other"}}]) {
    await assert.rejects(fetchVisitResources(session(), async (input,init) =>
      String(input).endsWith("Encounter/e1") ? json({resourceType:"Encounter",id:"e1",...links}) :
        fakeEpic()(input,init)), /does not match/);
  }
});

test("signed import separates identity, protected demographics and clinical content", () => {
  const key = () => randomBytes(32).toString("hex");
  const keys = { keyId:randomUUID(), signing:key(), artifact:key(), demographics:key(), version:"1",
    ring:JSON.stringify({1:{lookup:key(),content:key()}}) };
  const resources = fixture();
  resources.medications = [{dosageInstruction:[{text:"first", timing:{repeat:{period:2,frequency:1}}},{text:"second"}]}];
  const visit = normalizeVisit(resources,instant);
  visit.issues = [{resource:"plans",code:"unavailable"},{resource:"orders",code:"incomplete"}];
  const input = {actor:randomUUID(),organization:randomUUID(),connection:randomUUID(),artifact:randomUUID(),
    occurrenceId:randomUUID(), clientId:randomUUID(), issuer:SANDBOX_ISSUER, snapshot:"synthetic",expires:1,visit};
  const proof = (changes:Partial<Parameters<typeof signImport>[0]> = {}) => JSON.parse(signImport({...input,...changes},keys).p_payload);
  const original = proof(), v = original.versions[1];
  assert.equal(original.date,"2026-09-18");
  assert.ok(!JSON.stringify(original).includes(visit.patient.name));
  const config = {clientId:"jaycare-demographics",clientSecret:keys.demographics,redirectUri:"patient:v1"};
  const aad = JSON.stringify([input.organization,original.patientId,1]);
  assert.deepEqual(decryptSession(original.encrypted,aad,config),{name:visit.patient.name});
  assert.throws(()=>decryptSession(original.encrypted,aad+"x",config));
  for (const date of ["2026-03","2026-02-30"," / 2026-03-01"]) {
    assert.equal(proof({visit:{...visit,encounter:{...visit.encounter,date}}}).date,null);
  }
  resources.medications = [{dosageInstruction:[{timing:{repeat:{frequency:1,period:2}},text:"first"},{text:"second"}]}];
  const refresh = normalizeVisit(resources,"later",undefined,[...visit.issues].reverse());
  assert.ok(proof({visit:refresh}).versions[1].content === v.content);
  assert.ok(proof({visit:{...visit,issues:[]}}).versions[1].content !== v.content);
  assert.ok(proof({visit:{...visit,medications:[...visit.medications].reverse()}}).versions[1].content !== v.content);
  assert.ok(proof({connection:randomUUID()}).versions[1].patient !== v.patient);
  assert.ok(proof({organization:randomUUID()}).versions[1].encounter !== v.encounter);
  assert.ok(proof({connection:input.connection.toUpperCase()}).versions[1].patient === v.patient);
  assert.throws(()=>proof({connection:input.connection.replaceAll("-","")}));
  assert.throws(()=>proof({occurrenceId:undefined}));
  assert.throws(()=>proof({clientId:"x".repeat(1025)}));
  assert.throws(()=>signImport(input,{...keys,signing:keys.artifact}));
  assert.throws(()=>signImport(input,{...keys,ring:"malformed"}),/^Error: Epic import unavailable$/);
});

test("concurrent initial loads do not duplicate Epic calls", async () => {
  const store = memoryStore(), calls: string[] = [];
  const results = await Promise.allSettled([loadVisit("id", false, store, fakeEpic(calls)), loadVisit("id", false, store, fakeEpic(calls))]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(calls.filter(x => x.endsWith("Patient/p1")).length, 1);
});

test("stored tokens and PHI are encrypted and bound to the opaque session identifier", () => {
  const config = { clientId: "client", clientSecret: "secret", redirectUri: "https://jaycare.example/ehr/callback" };
  const payload = { session: session(), visit: normalizeVisit(fixture(), instant) }, hash = sessionHash("opaque");
  const encrypted = encryptSession(payload, hash, config);
  assert.ok(!encrypted.includes("private-token")); assert.ok(!encrypted.includes("Synthetic"));
  assert.deepEqual(decryptSession(encrypted, hash, config), JSON.parse(JSON.stringify(payload)));
  assert.throws(() => decryptSession(encrypted, sessionHash("other"), config), /invalid/);
  assert.throws(() => decryptSession(encrypted, hash, { ...config, clientSecret: "rotated" }), /invalid/);
});

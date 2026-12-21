import assert from "node:assert/strict";
import test from "node:test";
import { evidenceFor, generationPrompt, sectionNames, validateSummary, SummarySizeError } from "../utils/artifacts/summary.ts";
import { normalizeVisit } from "../utils/epic/normalize.ts";
import { encryptSession, decryptSession } from "../utils/epic/session-crypto.ts";
const visit = () => normalizeVisit({ patient: { id: "private-patient", name: [{ text: "Private name" }], birthDate: "1970-01-01" },
  encounter: { id: "private-encounter" }, reasons: [], diagnoses: [], medications: [], allergies: [], vitals: [], reports: [], resultObservations: [], procedures: [], plans: [], orders: [] }, new Date().toISOString());
test("generation excludes identity and resource identifiers, preserving dose qualifiers", () => {
  const v = visit();
  v.medications = [{ id: "private-medication", name: "Example", dose: "10 mg", frequency: "twice daily", instructions: "With food" }];
  const evidence = JSON.stringify(evidenceFor(v));
  for (const excluded of ["Private name", "private-patient", "private-encounter", "private-medication", "1970-01-01"]) assert.ok(!evidence.includes(excluded));
  assert.ok(evidence.includes("twice daily")); assert.ok(evidence.includes("With food"));
});
test("patient-only and oversized snapshots fail rather than silently dropping evidence", () => {
  const v = visit(); v.dataScope = "patient";
  assert.throws(() => generationPrompt(v));
  v.dataScope = "encounter"; v.reasonForVisit = ["a".repeat(25000)];
  assert.throws(() => generationPrompt(v));
});
test("summary schema rejects malformed output and invented source categories", () => {
  const valid = sectionNames.map(title => ({ title, text: "Not documented", sources: [] }));
  assert.deepEqual(validateSummary(valid), valid);
  assert.throws(() => validateSummary(valid.slice(1)));
  assert.throws(() => validateSummary(valid.map(s => ({ ...s, sources: ["invented"] }))));
  assert.throws(() => validateSummary(valid.map(s => ({ ...s, text: "a".repeat(12001) }))));
});
test("summary ciphertext cannot be substituted for a snapshot or another artifact", () => {
  const config = { clientId: "artifact-test", clientSecret: "synthetic-test-key", redirectUri: "artifact:v1" };
  const ciphertext = encryptSession({ text: "synthetic" }, "summary:one", config);
  assert.deepEqual(decryptSession(ciphertext, "summary:one", config), { text: "synthetic" });
  assert.throws(() => decryptSession(ciphertext, "snapshot:one", config));
  assert.throws(() => decryptSession(ciphertext, "summary:two", config));
});

test("summary validation accounts for UTF-8, JSON escaping and the encrypted storage limit", () => {
  const config = { clientId: "artifact-test", clientSecret: "synthetic-test-key", redirectUri: "artifact:v1" };
  const summary = (text: string) => sectionNames.map(title => ({ title, text, sources: [] }));
  const accepted = validateSummary(summary("界".repeat(8000)));
  assert.ok(encryptSession(accepted, "summary:one", config).length <= 200000);
  assert.throws(() => validateSummary(summary("界".repeat(12000))), SummarySizeError);
  assert.throws(() => validateSummary(summary("\u0000".repeat(12000))), SummarySizeError);
  assert.doesNotThrow(() => validateSummary(summary("a".repeat(12000))));
});

test("clinical and verification statuses survive normalization and generation evidence", () => {
  const v = normalizeVisit({ patient: { id: "synthetic-patient" }, encounter: { id: "synthetic-encounter" },
    reasons: [], diagnoses: [{ code: { text: "Synthetic diagnosis" }, clinicalStatus: { coding: [{ code: "resolved" }] }, verificationStatus: { coding: [{ code: "refuted" }] } }],
    allergies: [{ code: { text: "Synthetic allergen" }, clinicalStatus: { text: "inactive" }, verificationStatus: { coding: [{ code: "entered-in-error" }] } }],
    medications: [], vitals: [], reports: [], resultObservations: [], procedures: [], plans: [], orders: [] }, "2026-12-10T12:00:00Z");
  const evidence = evidenceFor(v);
  assert.equal(evidence.diagnoses[0].clinicalStatus, "resolved");
  assert.equal(evidence.diagnoses[0].verificationStatus, "refuted");
  assert.equal(evidence.allergies[0].clinicalStatus, "inactive");
  assert.equal(evidence.allergies[0].verificationStatus, "entered-in-error");
  assert.match(generationPrompt(v).system, /never present refuted, resolved, inactive or entered-in-error records as current confirmed findings/);
  assert.equal(evidenceFor(visit()).diagnoses.length, 0);
});

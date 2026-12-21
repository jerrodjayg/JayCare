import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { clinicalJsonRequest, assertClinicalDestination } from "../utils/ai/privacy.ts";
import { getAnswerGenerator } from "../utils/rag/answer.ts";
import { getEmbeddingProvider } from "../utils/rag/embeddings.ts";
import { generationConfig } from "../utils/rag/config.ts";
import { generationPrompt, sectionNames, validateSummary } from "../utils/artifacts/summary.ts";
import { normalizeVisit } from "../utils/epic/normalize.ts";

test("synthetic clinical evidence survives minimization across all text leaves", () => {
  const visit = normalizeVisit({ patient: { id: "synthetic-patient", name: [{ text: "Synthetic Example" }], birthDate: "1970-01-01" },
    encounter: { id: "synthetic-encounter" }, reasons: [], diagnoses: [], medications: [], allergies: [], vitals: [], reports: [], resultObservations: [], procedures: [], plans: [], orders: [] }, "2026-12-17");
  const note = "Synthetic Example DOB: 1970-01-01 MRN: TEST123 contact test@example.invalid 555-123-4567 Patient/synthetic-patient. Wheezing improved; follow up in 3 days.";
  visit.reasonForVisit = [note];
  visit.carePlan = [{ description: note }];
  visit.results = [{ name: "Potassium", value: "4.2", unit: "mmol/L", interpretation: note }];
  visit.medications = [{ name: "Albuterol", dose: "2 puffs", frequency: "every 4 hours as needed", instructions: note,
    dosageDetails: JSON.stringify({ text: note, identifier: [{ value: "hidden private metadata" }],
      timing: { repeat: { frequency: 2, period: 1, periodUnit: "d" } }, doseAndRate: [{ doseQuantity: { value: 2, unit: "puffs" } }] }) }];
  const original = JSON.stringify(visit);
  const prompt = generationPrompt(visit);
  for (const token of ["Synthetic Example", "1970-01-01", "TEST123", "test@example.invalid", "555-123-4567", "synthetic-patient", "hidden private metadata"]) assert.ok(!prompt.user.includes(token), token);
  for (const token of ["Wheezing improved", "3 days", "2 puffs", "every 4 hours as needed", "4.2", "mmol/L", 'periodUnit', 'doseQuantity']) assert.ok(prompt.user.includes(token), token);
  assert.equal(JSON.stringify(visit), original);
  visit.patient.id = "100";
  visit.medications[0].id = "daily";
  visit.medications[0].dose = "100 mg";
  visit.medications[0].frequency = "daily";
  assert.match(generationPrompt(visit).user, /100 mg/);
  assert.match(generationPrompt(visit).user, /daily/);
  visit.medications[0].dosageDetails = JSON.stringify({ modifierExtension: [{ valueString: "clinical qualifier" }] });
  assert.throws(() => generationPrompt(visit), /Clinical extensions require review/);
});

test("all clinical destinations require exact approval; failures never fall back or log payloads", async () => {
  const env = { ...process.env };
  const config = { ...generationConfig };
  const originalFetch = globalThis.fetch;
  const logs: unknown[][] = [];
  const originalLog = console.log, originalWarn = console.warn, originalError = console.error;
  console.log = console.warn = console.error = (...args) => { logs.push(args); };
  const destination = { provider: "ollama", endpoint: "http://127.0.0.1:11434/api/chat", model: "synthetic-model" };
  let calls = 0;
  try {
    delete process.env.AI_CLINICAL_DESTINATIONS;
    globalThis.fetch = async () => { calls++; throw new Error("synthetic patient and secret-key"); };
    await assert.rejects(clinicalJsonRequest(destination, { body: "synthetic patient" }));
    assert.equal(calls, 0);
    process.env.AI_CLINICAL_DESTINATIONS = JSON.stringify([destination]);
    assert.doesNotThrow(() => assertClinicalDestination(destination));
    for (const changed of [ { model: "fallback-model" }, { provider: "anthropic" },
      { endpoint: "https://unapproved.invalid/api/chat" }, { endpoint: destination.endpoint + "?secret=key" },
      { endpoint: "http://user:password@127.0.0.1:11434/api/chat" }]) {
      assert.throws(() => assertClinicalDestination({ ...destination, ...changed }));
    }
    Object.assign(generationConfig, { provider: "ollama", ollamaBaseUrl: "http://127.0.0.1:11434", ollamaModel: destination.model });
    const generator = getAnswerGenerator();
    await assert.rejects(generator.generate("synthetic patient", "secret-key"), error => {
      assert.equal(inspect(error).includes("secret-key"), false);
      assert.equal((error as Error).cause, undefined);
      return true;
    });
    assert.equal(calls, 1);
    for (const response of [new Response("synthetic patient secret-key", { status: 500 }),
      new Response("synthetic patient secret-key"), Response.json({ message: { content: { private: "secret-key" } } })]) {
      globalThis.fetch = async () => { calls++; return response; };
      await assert.rejects(generator.generate("synthetic patient", "secret-key"), error => !inspect(error).includes("secret-key"));
    }
    const candidate = sectionNames.map(title => ({ title, text: "Synthetic draft", sources: [] }));
    globalThis.fetch = async (_url, init) => {
      calls++;
      assert.equal(init?.redirect, "error"); assert.equal(init?.cache, "no-store");
      return Response.json({ message: { content: JSON.stringify(candidate) } });
    };
    assert.deepEqual(validateSummary(JSON.parse(await generator.generate("synthetic system", "synthetic evidence"))), candidate);
    // Policy changes apply even to an already-created generator.
    process.env.AI_CLINICAL_DESTINATIONS = "[]";
    const previous = calls;
    await assert.rejects(generator.generate("synthetic", "synthetic"));
    Object.assign(generationConfig, { provider: "anthropic" }); process.env.ANTHROPIC_API_KEY = "synthetic-key";
    await assert.rejects(getAnswerGenerator().generate("synthetic", "synthetic"));
    process.env.RAG_EMBEDDING_PROVIDER = "openai"; process.env.OPENAI_API_KEY = "synthetic-key";
    await assert.rejects(getEmbeddingProvider().embedQuery("synthetic patient"));
    assert.equal(calls, previous);
    process.env.AI_CLINICAL_DESTINATIONS = "malformed";
    assert.throws(() => assertClinicalDestination(destination));
    const anthropic = { provider: "anthropic", endpoint: "https://api.anthropic.com/v1/messages", model: generationConfig.anthropicModel };
    const embedding = { provider: "openai", endpoint: "https://api.openai.com/v1/embeddings", model: "text-embedding-3-small" };
    process.env.AI_CLINICAL_DESTINATIONS = JSON.stringify([anthropic, embedding]);
    globalThis.fetch = async (url, init) => {
      assert.equal(init?.redirect, "error");
      return String(url) === anthropic.endpoint ? Response.json({ content: [{ type: "text", text: JSON.stringify(candidate) }] }) :
        Response.json({ data: [{ index: 0, embedding: [0.1, 0.2] }] });
    };
    assert.deepEqual(validateSummary(JSON.parse(await getAnswerGenerator().generate("synthetic", "synthetic"))), candidate);
    assert.deepEqual(await getEmbeddingProvider().embedQuery("synthetic"), [0.1, 0.2]);
    globalThis.fetch = async () => new Response("synthetic patient secret-key");
    await assert.rejects(getEmbeddingProvider().embedQuery("synthetic"), error => !inspect(error).includes("secret-key"));
    Object.assign(generationConfig, { provider: "ollama", ollamaBaseUrl: "invalid secret-key" });
    assert.throws(() => getAnswerGenerator(), error => !inspect(error).includes("secret-key"));
    assert.deepEqual(logs, []);
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(generationConfig, config);
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
    Object.assign(process.env, env);
    console.log = originalLog; console.warn = originalWarn; console.error = originalError;
  }
});

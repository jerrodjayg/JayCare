import test from "node:test";
import assert from "node:assert/strict";
import { getEmbeddingProvider } from "../utils/rag/embeddings.ts";

test("Voyage document and query requests independently enforce the clinical gate", async () => {
  const originalFetch = globalThis.fetch;
  const env = { ...process.env };
  let calls = 0;
  try {
    process.env.RAG_EMBEDDING_PROVIDER = "voyage";
    process.env.VOYAGE_API_KEY = "synthetic-key";
    delete process.env.AI_CLINICAL_DESTINATIONS;
    globalThis.fetch = async (_url, init) => {
      calls++;
      assert.equal(init?.redirect, "error");
      return Response.json({ data: [{ index: 0, embedding: [0.3] }] });
    };
    const provider = getEmbeddingProvider();
    await assert.rejects(provider.embedDocuments(["synthetic clinical evidence"]));
    await assert.rejects(provider.embedQuery("synthetic question"));
    assert.equal(calls, 0);
    process.env.AI_CLINICAL_DESTINATIONS = JSON.stringify([{ provider: "voyage", endpoint: "https://api.voyageai.com/v1/embeddings", model: "voyage-3.5-lite" }]);
    assert.deepEqual(await provider.embedDocuments(["synthetic clinical evidence"]), [[0.3]]);
    assert.deepEqual(await provider.embedQuery("synthetic question"), [0.3]);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
    Object.assign(process.env, env);
  }
});

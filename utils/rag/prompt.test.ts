import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  UNSUPPORTED_ANSWER,
  buildContextBlock,
  buildSystemPrompt,
  buildUserPrompt,
  parseCitations,
  stripCitationMarkers,
} from "./prompt.ts";
import type { RetrievedChunk } from "./retrieval.ts";

const chunk = (overrides: Partial<RetrievedChunk> = {}): RetrievedChunk => ({
  chunkId: "chunk-1",
  sourceScope: "visit",
  sourceId: "source-1",
  sourceType: "discharge_instructions",
  title: null,
  content: "Take one capsule every 8 hours.",
  chunkIndex: 0,
  similarity: 0.8,
  rankingScore: 0.92,
  ...overrides,
});

describe("buildSystemPrompt", () => {
  it("embeds the exact refusal string the model is told to emit", () => {
    assert.ok(buildSystemPrompt().includes(UNSUPPORTED_ANSWER));
  });

  it("instructs the model not to diagnose or change doses", () => {
    const prompt = buildSystemPrompt().toLowerCase();
    assert.ok(prompt.includes("do not diagnose"));
    assert.ok(prompt.includes("dose"));
  });
});

describe("buildContextBlock", () => {
  it("labels chunks positionally from S1", () => {
    const block = buildContextBlock([
      chunk({ chunkId: "a", content: "first" }),
      chunk({ chunkId: "b", content: "second" }),
    ]);
    assert.ok(block.includes("[S1]"));
    assert.ok(block.includes("[S2]"));
    assert.ok(block.indexOf("[S1]") < block.indexOf("[S2]"));
  });

  it("marks visit chunks as belonging to this patient's visit", () => {
    assert.ok(buildContextBlock([chunk()]).includes("This patient's visit"));
  });

  it("uses the document title for organization chunks", () => {
    const block = buildContextBlock([
      chunk({ sourceScope: "organization", title: "Contacting the clinic" }),
    ]);
    assert.ok(block.includes("Contacting the clinic"));
    assert.ok(!block.includes("This patient's visit"));
  });
});

describe("buildUserPrompt", () => {
  it("states plainly when nothing was retrieved", () => {
    assert.ok(buildUserPrompt("anything?", []).includes("no relevant information"));
  });

  it("includes the question", () => {
    assert.ok(buildUserPrompt("when do I take it?", [chunk()]).includes("when do I take it?"));
  });
});

describe("parseCitations", () => {
  const chunks = [
    chunk({ chunkId: "a" }),
    chunk({ chunkId: "b" }),
    chunk({ chunkId: "c" }),
  ];

  it("maps labels back to the right chunks", () => {
    const cited = parseCitations("Every 8 hours [S2].", chunks);
    assert.deepEqual(cited.map((c) => c.chunkId), ["b"]);
  });

  it("handles several citations and de-duplicates them", () => {
    const cited = parseCitations("Text [S1][S3] more [S1].", chunks);
    assert.deepEqual(cited.map((c) => c.chunkId), ["a", "c"]);
  });

  it("returns citations in chunk order regardless of mention order", () => {
    const cited = parseCitations("[S3] then [S1]", chunks);
    assert.deepEqual(cited.map((c) => c.chunkId), ["a", "c"]);
  });

  it("drops fabricated out-of-range labels rather than trusting them", () => {
    assert.deepEqual(parseCitations("Confident nonsense [S9].", chunks), []);
  });

  it("returns nothing when the model cited nothing", () => {
    assert.deepEqual(parseCitations("No citation here.", chunks), []);
  });
});

describe("stripCitationMarkers", () => {
  it("removes markers and tidies the spacing", () => {
    assert.equal(
      stripCitationMarkers("Take it every 8 hours [S1] with food [S2]."),
      "Take it every 8 hours with food.",
    );
  });

  it("leaves an uncited answer untouched", () => {
    assert.equal(stripCitationMarkers("Plain answer."), "Plain answer.");
  });

  it("leaves the refusal string byte-identical so equality checks still hold", () => {
    assert.equal(stripCitationMarkers(UNSUPPORTED_ANSWER), UNSUPPORTED_ANSWER);
  });
});

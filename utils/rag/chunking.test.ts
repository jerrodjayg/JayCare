// Run with: npm run test:unit
//
// Uses the Node built-in test runner so the repo gains test coverage without a
// new dependency.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chunkSourceText, normalizeSourceText } from "./chunking.ts";

const OPTIONS = {
  targetCharacters: 200,
  overlapCharacters: 40,
  minimumCharacters: 30,
  maximumCharacters: 300,
};

describe("normalizeSourceText", () => {
  it("normalizes CRLF and CR line endings", () => {
    assert.equal(normalizeSourceText("a\r\nb\rc"), "a\nb\nc");
  });

  it("converts non-breaking spaces to ordinary spaces", () => {
    assert.equal(normalizeSourceText("take one tablet"), "take one tablet");
  });

  it("strips zero-width characters rather than spacing them out", () => {
    assert.equal(normalizeSourceText("ibu​profen﻿"), "ibuprofen");
  });

  it("collapses repeated spaces and trims line-trailing whitespace", () => {
    assert.equal(normalizeSourceText("a  b   c   \nd \n"), "a b c\nd");
  });

  it("collapses runs of blank lines but keeps paragraph separation", () => {
    assert.equal(normalizeSourceText("one\n\n\n\n\ntwo"), "one\n\ntwo");
  });

  it("returns an empty string for whitespace-only input", () => {
    assert.equal(normalizeSourceText("   \n\n \t "), "");
  });
});

describe("chunkSourceText", () => {
  it("returns no chunks for blank input", () => {
    assert.deepEqual(chunkSourceText("   \n  "), []);
  });

  it("keeps a short document as a single chunk", () => {
    const chunks = chunkSourceText("Take one tablet daily.", OPTIONS);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0].content, "Take one tablet daily.");
    assert.equal(chunks[0].chunkIndex, 0);
  });

  it("produces gap-free ascending chunk indexes", () => {
    const text = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ${"word ".repeat(20)}`).join("\n\n");
    const chunks = chunkSourceText(text, OPTIONS);
    assert.ok(chunks.length > 1, "expected multiple chunks");
    chunks.forEach((chunk, index) => assert.equal(chunk.chunkIndex, index));
  });

  it("respects the maximum size ceiling", () => {
    const text = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ${"word ".repeat(20)}`).join("\n\n");
    for (const chunk of chunkSourceText(text, OPTIONS)) {
      assert.ok(
        chunk.content.length <= OPTIONS.maximumCharacters + OPTIONS.overlapCharacters,
        `chunk of ${chunk.content.length} exceeded ceiling`,
      );
    }
  });

  it("splits a single oversized paragraph with no blank lines", () => {
    const text = "Sentence one. ".repeat(60);
    const chunks = chunkSourceText(text, OPTIONS);
    assert.ok(chunks.length > 1, "expected the long paragraph to be split");
  });

  it("never splits mid-word", () => {
    const text = "supercalifragilistic ".repeat(80);
    for (const chunk of chunkSourceText(text, OPTIONS)) {
      for (const word of chunk.content.split(/\s+/).filter(Boolean)) {
        assert.equal(word, "supercalifragilistic", `found a split word: ${word}`);
      }
    }
  });

  it("offsets resolve back to the exact chunk text", () => {
    const text = Array.from({ length: 10 }, (_, i) => `Instruction ${i}. ${"detail ".repeat(15)}`).join("\n\n");
    const normalized = normalizeSourceText(text);
    for (const chunk of chunkSourceText(text, OPTIONS)) {
      assert.equal(
        normalized.slice(chunk.startOffset, chunk.endOffset),
        chunk.content,
        "offsets must resolve back to the chunk content",
      );
    }
  });

  it("overlaps consecutive chunks so boundary-straddling text stays retrievable", () => {
    const text = Array.from({ length: 10 }, (_, i) => `Instruction ${i}. ${"detail ".repeat(15)}`).join("\n\n");
    const chunks = chunkSourceText(text, OPTIONS);
    assert.ok(chunks.length > 1);
    for (let index = 1; index < chunks.length; index += 1) {
      assert.ok(
        chunks[index].startOffset < chunks[index - 1].endOffset,
        `chunk ${index} should start before the previous chunk ended`,
      );
    }
  });

  it("covers the whole document with no dropped text", () => {
    const text = Array.from({ length: 8 }, (_, i) => `Para ${i}. ${"word ".repeat(25)}`).join("\n\n");
    const normalized = normalizeSourceText(text);
    const chunks = chunkSourceText(text, OPTIONS);
    assert.equal(chunks[0].startOffset, 0);
    assert.equal(chunks[chunks.length - 1].endOffset, normalized.length);
    for (let index = 1; index < chunks.length; index += 1) {
      assert.ok(
        chunks[index].startOffset <= chunks[index - 1].endOffset,
        "consecutive chunks must not leave an uncovered gap",
      );
    }
  });

  it("does not emit a runt trailing fragment", () => {
    const text = `${"word ".repeat(45)}\n\nx.`;
    const chunks = chunkSourceText(text, OPTIONS);
    const last = chunks[chunks.length - 1];
    assert.ok(
      chunks.length === 1 || last.content.length >= OPTIONS.minimumCharacters,
      `trailing chunk of ${last.content.length} chars should have been merged`,
    );
  });

  it("is deterministic across repeated runs", () => {
    const text = Array.from({ length: 10 }, (_, i) => `Para ${i}. ${"word ".repeat(18)}`).join("\n\n");
    assert.deepEqual(chunkSourceText(text, OPTIONS), chunkSourceText(text, OPTIONS));
  });

  // Regressions found by adversarial review. Each of these produced wrong output
  // before the fix, and none were caught by the tests above.

  it("does not breach the ceiling when merging a runt tail", () => {
    // The merge used to append the runt unconditionally, producing 301 chars.
    const text = `${"word ".repeat(59).trim()}\n\ntail.`;
    for (const chunk of chunkSourceText(text, OPTIONS)) {
      assert.ok(
        chunk.content.length <= OPTIONS.maximumCharacters + OPTIONS.overlapCharacters,
        `runt merge produced a ${chunk.content.length} char chunk`,
      );
    }
  });

  it("merges runts that are not at the end", () => {
    // Only the tail used to be folded, so interior 9-10 char chunks were stored
    // and then competed for top-K slots against real evidence.
    const text = [
      "tiny para.",
      "B".repeat(250),
      "tiny two.",
      "C".repeat(250),
      "D".repeat(250),
    ].join("\n\n");
    const runts = chunkSourceText(text, OPTIONS).filter(
      (chunk) => chunk.content.length < OPTIONS.minimumCharacters,
    );
    assert.deepEqual(runts, [], `interior runts survived: ${runts.map((r) => r.content)}`);
  });

  it("never lets a chunk swallow its predecessor whole", () => {
    // Overlap was clamped only at 0, so a short first chunk could be entirely
    // contained in the second, yielding two near-identical vectors.
    const text = `Short first.\n\n${"word ".repeat(60).trim()}`;
    const chunks = chunkSourceText(text, OPTIONS);
    for (let index = 1; index < chunks.length; index += 1) {
      assert.ok(
        chunks[index].startOffset > chunks[index - 1].startOffset,
        `chunk ${index} starts at or before the chunk it overlaps`,
      );
    }
  });

  it("terminates on a single token longer than the ceiling", () => {
    const chunks = chunkSourceText("A".repeat(700), OPTIONS);
    assert.ok(chunks.length > 1);
    assert.equal(chunks.map((chunk) => chunk.content).join("").length, 700);
  });

  it("does not hang when handed a non-positive ceiling", () => {
    const chunks = chunkSourceText("some text here to split", {
      ...OPTIONS,
      maximumCharacters: 0,
    });
    assert.ok(chunks.length > 0);
  });
});

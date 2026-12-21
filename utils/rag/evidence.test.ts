import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessEvidence, assessRetrievedEvidence, type SummaryRevision } from "./evidence.ts";
import type { RetrievedChunk } from "./retrieval.ts";

const summary: SummaryRevision = {
  id: "summary-a",
  mirrorSourceId: "source-a",
  revision: 2,
  status: "approved",
  lines: [
    "You were seen for knee pain.",
    "Follow up in two weeks.",
    "Your follow-up is at the West clinic.",
    "Your X-ray is scheduled for Monday.",
    "Your X-ray is scheduled for Friday.",
  ],
};
const question = "When should I follow up?";
const chunk: RetrievedChunk = {
  chunkId: "chunk-a",
  sourceScope: "visit",
  sourceId: "source-a",
  sourceType: "visit_summary",
  title: null,
  content: summary.lines.join("\n"),
  chunkIndex: 0,
  similarity: 0.99,
  rankingScore: 1,
};

describe("Evidence sufficiency", () => {
  it("returns verbatim references only for requested fields, with revision and line", () => {
    assert.deepEqual(assessEvidence("  WHEN and WHERE should I follow up? ", summary), {
      status: "supported",
      references: [2, 3].map((line) => ({
        summaryId: summary.id,
        revision: 2,
        line,
        quote: summary.lines[line - 1],
      })),
    });
  });

  it("treats the same fact repeated as one reference", () => {
    const result = assessEvidence(question, {
      ...summary,
      lines: [...summary.lines, "Follow up in two weeks."],
    });
    assert.equal(result.status, "supported");
    assert.equal(result.references.length, 1);
  });

  it("handles changing values without reading a fixture answer", () => {
    const result = assessEvidence(question, { ...summary, lines: ["Follow up in 19 days."] });
    assert.equal(result.status, "supported");
    assert.equal(result.references[0].quote, "Follow up in 19 days.");
  });

  it("refuses partial and compound questions even if there is a related fact", () => {
    const result = assessEvidence("When should I follow up and how much will it cost?", summary);
    assert.equal(result.status, "insufficient");
    assert.equal(result.reason, "partial");
    assert.deepEqual(
      result.references.map((ref) => ref.line),
      [2],
    );
    for (const q of [
      "When should I follow up? What is my dose?",
      "When should I follow up if I get worse?",
      "When should I follow up? [S1]",
    ]) {
      assert.equal(assessEvidence(q, summary).status, "insufficient");
    }
  });

  it("does not infer a dose, interaction, test result or treatment change", () => {
    for (const q of [
      "How much ibuprofen should I take?",
      "Can I take these together?",
      "What did the X-ray show?",
      "Should I double the dose?",
    ]) {
      assert.equal(assessEvidence(q, summary).status, "insufficient");
    }
  });

  it("preserves both sides of a conflict and keeps distinct tests separate", () => {
    const result = assessEvidence("When is my X-ray?", summary);
    assert.equal(result.status, "conflicting");
    assert.deepEqual(
      result.references.map((ref) => ref.line),
      [4, 5],
    );
    const other = assessEvidence("When is my MRI?", {
      ...summary,
      lines: [...summary.lines, "Your MRI is scheduled for Saturday."],
    });
    assert.equal(other.status, "supported");
    assert.deepEqual(
      other.references.map((ref) => ref.line),
      [6],
    );
  });

  it("refuses time-only locations, placeholder facts and invalid dates", () => {
    for (const [question, line] of [
      ["Where is my follow-up?", "Your follow-up is at 9 AM."],
      ["Where is my follow-up?", "Your follow-up is at noon."],
      ["Which medication was listed?", "Your medication is pending."],
      ["Which medication was listed?", "Your medication is unknown."],
      ["Where was I referred?", "Your referral is to be determined."],
      ["When is my X-ray?", "Your X-ray is scheduled for February 30."],
      ["When is my X-ray?", "Your X-ray is scheduled for June 0."],
    ]) {
      assert.equal(assessEvidence(question, { ...summary, lines: [line] }).status, "insufficient");
    }
  });

  it("groups simple spelling variants and return appointments before checking conflicts", () => {
    for (const [question, ...lines] of [
      [
        "When is my Xray?",
        "Your X ray is scheduled for Monday.",
        "Your X-ray is scheduled for Tuesday.",
      ],
      [
        "When should I follow up?",
        "Follow up in one week.",
        "Your followup appointment is scheduled for Monday.",
      ],
      [
        "When is my follow-up?",
        "Your return visit is scheduled for Monday.",
        "Your follow-up is scheduled for Friday.",
      ],
    ]) {
      assert.equal(assessEvidence(question, { ...summary, lines }).status, "conflicting");
    }
  });

  it("matches scheduled follow-ups on both sides without inferring a date from an interval", () => {
    const lines = ["Your follow-up is scheduled for Monday."];
    for (const q of ["What day is my follow-up?", "When is my follow-up scheduled?"]) {
      assert.equal(assessEvidence(q, { ...summary, lines }).status, "supported");
      assert.equal(assessEvidence(q, summary).status, "insufficient");
      assert.equal(
        assessEvidence(q, {
          ...summary,
          lines: [...lines, "Your return appointment is scheduled for Friday."],
        }).status,
        "conflicting",
      );
    }
    const scan = {
      ...summary,
      lines: [
        "Your X-ray is scheduled for Monday.",
        "Your X-ray appointment is scheduled for Friday.",
      ],
    };
    for (const q of ["When is my X-ray?", "When is my X-ray appointment?"]) {
      assert.equal(assessEvidence(q, scan).status, "conflicting");
    }
  });

  it("applies a calendar qualifier only to the event that was asked about", () => {
    const visit = {
      ...summary,
      lines: ["Follow up in two weeks.", "Your MRI is scheduled for Friday."],
    };
    const result = assessEvidence("When should I follow up and what day is my MRI?", visit);
    assert.equal(result.status, "supported");
    assert.deepEqual(
      result.references.map((r) => r.line),
      [1, 2],
    );
    assert.equal(
      assessEvidence("What day is my follow-up and when is my MRI?", visit).status,
      "insufficient",
    );
  });

  it("requires an approved revision, known instruction format and bounded questions", () => {
    for (const input of [
      null,
      { ...summary, status: "draft" as const },
      { ...summary, revision: 0 },
      { ...summary, id: "" },
      { ...summary, lines: [] },
      { ...summary, lines: [...summary.lines, "Cancel that follow-up."] },
    ]) {
      assert.equal(assessEvidence(question, input).status, "insufficient");
    }
    assert.equal(assessEvidence(" ".repeat(1000) + question, summary).status, "insufficient");
    assert.equal(assessEvidence("", summary).status, "insufficient");
  });

  it("does not trust a high score, a different source, a stale mirror or a truncated conflict", () => {
    const xray = "When is my X-ray?";
    for (const candidate of [
      { ...chunk, sourceScope: "organization" as const },
      { ...chunk, sourceType: "note" },
      { ...chunk, sourceId: "other" },
      { ...chunk, chunkIndex: 1 },
      { ...chunk, content: summary.lines.slice(0, -1).join("\n") },
      { ...chunk, content: chunk.content.replace("Friday", "Monday") },
    ]) {
      assert.equal(assessRetrievedEvidence(xray, summary, [candidate]).status, "insufficient");
    }
    assert.equal(assessRetrievedEvidence(question, summary, []).status, "insufficient");
    assert.equal(assessRetrievedEvidence(question, summary, [chunk, chunk]).status, "insufficient");
    assert.equal(
      assessRetrievedEvidence(question, { ...summary, mirrorSourceId: undefined }, [chunk]).status,
      "insufficient",
    );
    assert.equal(assessRetrievedEvidence(xray, summary, [chunk]).status, "conflicting");
    assert.equal(assessRetrievedEvidence(question, summary, [chunk]).status, "supported");
  });
});

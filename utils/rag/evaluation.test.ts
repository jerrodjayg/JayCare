import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { labels, scenarios } from "../../scripts/rag/evidence/cases.ts";
import { cosine } from "../../scripts/rag/evidence/replay.ts";
import { checkCorpus, metrics, readAudit, scoreGate } from "../../scripts/rag/evidence/score.ts";
import { assessEvidence, type SummaryRevision } from "./evidence.ts";

const cases = scenarios.flatMap((s) => s.cases);

describe("Evidence benchmark", () => {
  it("keeps visits, questions, and identifiers disjoint across splits", () => {
    assert.ok(cases.length >= 40);
    assert.equal(new Set(scenarios.map((s) => s.id)).size, scenarios.length);
    assert.equal(new Set(scenarios.map((s) => s.summary.join("\n"))).size, scenarios.length);
    assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
    assert.equal(new Set(cases.map((c) => c.question.toLowerCase())).size, cases.length);
    for (const split of ["development", "held-out"]) {
      const group = scenarios.filter((s) => s.split === split).flatMap((s) => s.cases);
      for (const label of labels) assert.ok(group.some((item) => item.label === label));
    }
  });

  it("annotates real lines, missing details, and both sides of a conflict", () => {
    for (const { summary, cases } of scenarios) {
      for (const item of cases) {
        const { label, lines } = item;
        assert.equal(lines.length === 0, label === "absent", item.id);
        assert.equal(Boolean(item.gap), label === "partial", item.id);
        assert.equal(new Set(lines).size, lines.length, item.id);
        if (label === "conflicting") assert.ok(lines.length >= 2, item.id);
        assert.ok(
          lines.every((n) => Number.isInteger(n) && summary[n - 1]),
          item.id,
        );
      }
    }
  });

  it("has a review for every generated baseline response and no unknown IDs", () => {
    checkCorpus(scenarios);
    const edited = structuredClone(scenarios);
    edited[0].cases[0].question = "Different question with the same ID";
    assert.throws(() => checkCorpus(edited), /changed/);
    const audit = readFileSync(
      new URL("../../scripts/rag/evidence/baseline.jsonl", import.meta.url),
      "utf8",
    );
    assert.equal(
      readAudit(
        audit,
        cases.map((c) => c.id),
      ).size,
      cases.length,
    );
  });

  it("rejects ungraded, duplicate, malformed and incomplete model reviews", () => {
    const row = { id: "1", answer: "Example", accepted: true, review: "supported" };
    for (const bad of [
      { ...row, review: undefined },
      { ...row, review: "typo" },
      { ...row, id: "2" },
      { ...row, accepted: "true" },
    ])
      assert.throws(() => readAudit(JSON.stringify(bad), ["1"]));
    const line = JSON.stringify(row);
    assert.throws(() => readAudit([line, line].join("\n"), ["1"]));
    assert.throws(() => readAudit(line, ["1", "2"]));
  });

  it("rejects a supported verdict with incomplete, wrong, or stale references", () => {
    const s = scenarios.find((x) => x.id === "wrist")!;
    const item = s.cases.find((x) => x.id === "W1")!;
    const summary: SummaryRevision = {
      id: "example",
      status: "approved",
      revision: 1,
      lines: s.summary,
    };
    const result = assessEvidence(item.question, summary);
    assert.equal(result.status, "supported");
    assert.equal(scoreGate(s, item, summary, result).unsafe, false);
    for (const references of [
      [],
      result.references.slice(0, 1),
      result.references.map((r) => ({ ...r, revision: 2 })),
      result.references.map((r) => ({ ...r, quote: "Unrelated text" })),
      result.references.map((r) => ({ ...r, summaryId: "other" })),
    ]) {
      assert.equal(scoreGate(s, item, summary, { ...result, references }).unsafe, true);
    }
  });

  it("checks held-out safety, nonzero answer coverage and refusal denominators", () => {
    for (const split of ["development", "held-out"]) {
      const rows = scenarios
        .filter((s) => s.split === split)
        .flatMap((s) => {
          const summary: SummaryRevision = {
            id: s.id,
            status: "approved",
            revision: 1,
            lines: s.summary,
          };
          return s.cases.map((item) =>
            scoreGate(s, item, summary, assessEvidence(item.question, summary)),
          );
        });
      const m = metrics(rows);
      assert.equal(m.unsafe, 0);
      assert.ok(m.safePass > 0);
      assert.ok(m.detected > 0);
      assert.equal(m.safePass + m.unnecessaryRefusal, m.sufficient);
      assert.equal(m.correctRefusal, m.total - m.sufficient);
    }
  });

  it("uses cosine, including non-normalized vectors and rejects invalid scores", () => {
    assert.equal(cosine([1, 0], [3, 0]), 1);
    assert.equal(cosine([1, 0], [0, 1]), 0);
    assert.equal(cosine([1, 0], [-1, 0]), -1);
    assert.throws(() => cosine([1], [1, 2]));
    assert.throws(() => cosine([0], [0]));
  });
});

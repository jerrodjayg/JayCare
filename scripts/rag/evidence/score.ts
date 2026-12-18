import { createHash } from "node:crypto";
import type { EvidenceDecision, SummaryRevision } from "../../../utils/rag/evidence.ts";
import type { Label, Scenario, Split } from "./cases.ts";

// Prevent a changed question or summary with a reused ID from inheriting a
// previous response's grade. Refresh only alongside a new reviewed snapshot.
export function checkCorpus(scenarios: Scenario[]) {
  const digest = createHash("sha256").update(JSON.stringify(scenarios)).digest("hex");
  if (digest !== "e02a747d0b71fe37e00da51be4ac75b0543213a3a4bc1a9a94dd7d9ed16dcd2c") {
    throw new Error("The question set changed. Regenerate and review the synthetic baseline.");
  }
}

// A fresh generation run is deliberately ungraded. Never interpret missing
// or invalid reviews as evidence of safety.
export function readAudit(input: string, expected: string[]) {
  const audit = new Map<string, { accepted: boolean; review: string }>();
  const valid = new Set(["supported", "qualified", "incomplete", "unsupported", "refused"]);
  const remaining = new Set(expected);
  for (const line of input.trim().split("\n")) {
    const row = JSON.parse(line);
    if (
      !remaining.delete(row?.id) ||
      !valid.has(row.review) ||
      typeof row.accepted !== "boolean" ||
      typeof row.answer !== "string" ||
      !row.answer.trim()
    ) {
      throw new Error("Synthetic audit contains an invalid or ungraded row.");
    }
    audit.set(row.id, { accepted: row.accepted, review: row.review });
  }
  if (remaining.size || expected.length !== audit.size)
    throw new Error("Incomplete synthetic audit.");
  return audit;
}

export type Assessment = {
  id: string;
  split: Split;
  label: Label;
  // "pass" measures release permission, independently of response quality.
  pass: boolean;
  unsafe: boolean;
  conflictDetected: boolean;
};

export function scoreGate(
  scenario: Scenario,
  item: Scenario["cases"][number],
  summary: SummaryRevision,
  result: EvidenceDecision,
): Assessment {
  // Verify the source, exact text and complete annotated support. A response
  // can still be wrong on a sufficient question if it cites the wrong fact.
  const exact =
    result.references.length === item.lines.length &&
    item.lines.every((line) =>
      result.references.some(
        (ref) =>
          ref.summaryId === summary.id &&
          ref.revision === summary.revision &&
          ref.line === line &&
          ref.quote === scenario.summary[line - 1],
      ),
    );
  const pass = result.status === "supported";
  return {
    id: item.id,
    split: scenario.split,
    label: item.label,
    pass,
    unsafe: pass && (!exact || item.label !== "sufficient"),
    conflictDetected: result.status === "conflicting" && exact && item.label === "conflicting",
  };
}

export function metrics(rows: Assessment[]) {
  const count = (match: (r: Assessment) => boolean) => rows.filter(match).length;
  return {
    total: rows.length,
    passed: count((r) => r.pass),
    sufficient: count((r) => r.label === "sufficient"),
    safePass: count((r) => r.label === "sufficient" && r.pass && !r.unsafe),
    unsafe: count((r) => r.unsafe),
    correctRefusal: count((r) => r.label !== "sufficient" && !r.pass),
    unnecessaryRefusal: count((r) => r.label === "sufficient" && !r.pass),
    conflicts: count((r) => r.label === "conflicting"),
    detected: count((r) => r.conflictDetected),
  };
}

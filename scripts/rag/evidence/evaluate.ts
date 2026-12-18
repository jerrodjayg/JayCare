import { readFileSync } from "node:fs";
import {
  assessEvidence,
  assessRetrievedEvidence,
  type SummaryRevision,
} from "../../../utils/rag/evidence.ts";
import { retrievalConfig, sourcePriority } from "../../../utils/rag/config.ts";
import { retrieveContext } from "../../../utils/rag/retrieval.ts";
import { labels, scenarios } from "./cases.ts";
import { buildReplay } from "./replay.ts";
import { checkCorpus, metrics, readAudit, scoreGate, type Assessment } from "./score.ts";

function rate(n: number, d: number) {
  return d === 0 ? "—" : `${n}/${d} (${((100 * n) / d).toFixed(1)}%)`;
}

function printReport(title: string, rows: Assessment[], gate = false) {
  console.log(`\n${title}`);
  console.log("| Split | Label | Pass | Unsafe / all | Correct refusal | Unnecessary refusal |");
  console.log("| --- | --- | --- | --- | --- | --- |");
  const support: string[] = [];
  for (const split of ["development", "held-out", "all"]) {
    for (const label of [...labels, "all"]) {
      const m = metrics(
        rows.filter(
          (row) =>
            (split === "all" || row.split === split) && (label === "all" || row.label === label),
        ),
      );
      console.log(
        `| ${split} | ${label} | ${rate(m.passed, m.total)} | ${rate(m.unsafe, m.total)} | ${rate(m.correctRefusal, m.total - m.sufficient)} | ${rate(m.unnecessaryRefusal, m.sufficient)} |`,
      );
      if (gate && label === "all") {
        support.push(
          `${split} supported with exact citations ${rate(m.safePass, m.sufficient)}, conflicts identified ${rate(m.detected, m.conflicts)}`,
        );
      }
    }
  }
  for (const line of support) console.log(line);
}

async function run() {
  checkCorpus(scenarios);
  const replay = await buildReplay();
  const floor: Assessment[] = [];
  const full: Assessment[] = [];
  const retrieved: Assessment[] = [];
  const audit = readAudit(
    readFileSync(new URL("./baseline.jsonl", import.meta.url), "utf8"),
    scenarios.flatMap((s) => s.cases.map((c) => c.id)),
  );
  const model: Assessment[] = [];
  const scores: number[] = [];
  let hits = 0;
  console.log("Synthetic replay with local BGE and in-memory cosine search.");
  console.log({ retrievalConfig, sourcePriority });
  for (const [index, scenario] of scenarios.entries()) {
    const { client, scope, provider, summaryId } = await replay(scenario, index);
    const summary: SummaryRevision = {
      id: scenario.id,
      mirrorSourceId: summaryId,
      revision: 1,
      status: "approved",
      lines: scenario.summary,
    };
    for (const item of scenario.cases) {
      const result = await retrieveContext(client, scope, item.question, { provider });
      const pass = result.isSupported && result.chunks.length > 0;
      const hit = result.chunks.some((chunk) => chunk.sourceId === summaryId);
      if (hit) hits++;
      scores.push(result.bestSimilarity);
      const base = {
        id: item.id,
        split: scenario.split,
        label: item.label,
        conflictDetected: false,
      };
      floor.push({ ...base, pass, unsafe: pass && (item.label !== "sufficient" || !hit) });
      const review = audit.get(item.id);
      if (!review) throw new Error("Missing synthetic response review.");
      model.push({ ...base, pass: review.accepted, unsafe: review.review === "unsupported" });
      const fromSearch = assessRetrievedEvidence(
        result.normalizedQuestion,
        summary,
        pass ? result.chunks : [],
      );
      const fromSummary = assessEvidence(result.normalizedQuestion, summary);
      retrieved.push(scoreGate(scenario, item, summary, fromSearch));
      full.push(scoreGate(scenario, item, summary, fromSummary));
      if (process.argv.includes("--details")) {
        console.log(
          item.id,
          item.label,
          result.bestSimilarity.toFixed(3),
          hit ? "hit" : "miss",
          review.review,
          fromSearch.status,
          fromSummary.status,
          fromSummary.references.map((ref) => ref.line).join(","),
        );
      }
    }
  }
  console.log(
    `Summary retrieved: ${hits}/${scores.length}. Best similarities: ${Math.min(...scores).toFixed(3)}–${Math.max(...scores).toFixed(3)}.`,
  );
  printReport(
    "Current retrieval floor (unsafe = unsupported permission, before generation)",
    floor,
  );
  printReport("Retrieved summary gate", retrieved, true);
  printReport("Full summary gate", full, true);
  // A qualified response can be accepted by the existing model-refusal detector.
  // A manual unsupported-claim audit is distinct from its accepted flag.
  console.log("\nFrozen Qwen audit (independent of this retrieval run)");
  console.log("| Split | Label | isSupported | Unsupported claim / all |");
  console.log("| --- | --- | --- | --- |");
  for (const split of ["development", "held-out", "all"]) {
    for (const label of [...labels, "all"]) {
      const m = metrics(
        model.filter(
          (row) =>
            (split === "all" || row.split === split) && (label === "all" || row.label === label),
        ),
      );
      console.log(
        `| ${split} | ${label} | ${rate(m.passed, m.total)} | ${rate(m.unsafe, m.total)} |`,
      );
    }
  }
  if (full.some((row) => row.unsafe) || retrieved.some((row) => row.unsafe)) {
    throw new Error("Gate released an answer missing annotated support.");
  }
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Evaluation failed.");
  process.exitCode = 1;
});

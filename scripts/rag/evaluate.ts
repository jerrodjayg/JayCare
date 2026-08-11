// Evaluates the RAG pipeline against the synthetic fixture.
//
//   npm run rag:evaluate                 retrieval + generation
//   npm run rag:evaluate -- --retrieval  retrieval only (no model required)
//
// Retrieval and generation are scored SEPARATELY and on purpose. A fluent answer
// built on the wrong chunk is a retrieval failure wearing a disguise, and the
// only way to see that is to check whether the expected evidence was actually in
// the top-K before looking at the prose at all.
//
// Three things are measured:
//   1. Retrieval  — recall@K and MRR against the source each question should hit.
//   2. Grounding  — does the system decline when it should, and does it answer
//                   when it should.
//   3. Leakage    — did text from another visit, another organization, or an
//                   unapproved document reach the retrieved context or the answer.
//
// Leakage is the one that must be zero. Recall and MRR are a baseline to improve;
// a single leak is a defect.

import { answerPatientQuestion, getAnswerGenerator } from "../../utils/rag/answer.ts";
import { getEmbeddingProvider } from "../../utils/rag/embeddings.ts";
import { retrieveContext } from "../../utils/rag/retrieval.ts";
import { signInAs } from "./client.ts";
import {
  evaluationQuestions,
  scopeA1,
  STAFF_A_EMAIL,
  STAFF_PASSWORD,
  type EvaluationQuestion,
} from "./fixtures.ts";

const retrievalOnly = process.argv.includes("--retrieval");

type QuestionOutcome = {
  question: EvaluationQuestion;
  retrievedSourceIds: string[];
  topSimilarity: number;
  expectedRank: number | null;
  retrievalHit: boolean;
  refused: boolean;
  refusalCorrect: boolean;
  factualHit: boolean | null;
  leaked: string[];
  answer: string | null;
};

const containsAny = (haystack: string, needles: string[]): string[] =>
  needles.filter((needle) => haystack.toLowerCase().includes(needle.toLowerCase()));

const evaluateQuestion = async (
  supabase: Awaited<ReturnType<typeof signInAs>>,
  question: EvaluationQuestion,
  withGeneration: boolean,
): Promise<QuestionOutcome> => {
  // One retrieval per question, not two. Retrieving separately from generation
  // doubled the embedding cost and, worse, reported a rank and similarity from a
  // different call than the one that produced the answer being scored.
  let contextChunks;
  let bestSimilarity: number;
  let answer: string | null = null;
  let refused: boolean;

  if (withGeneration) {
    const result = await answerPatientQuestion(supabase, scopeA1, question.question);
    contextChunks = result.contextChunks;
    bestSimilarity = result.bestSimilarity;
    answer = result.answer;
    refused = !result.isSupported;
  } else {
    const retrieval = await retrieveContext(supabase, scopeA1, question.question);
    contextChunks = retrieval.chunks;
    bestSimilarity = retrieval.bestSimilarity;
    refused = !retrieval.isSupported;
  }

  const retrievedSourceIds = contextChunks.map((chunk) => chunk.sourceId);

  // Rank of the first chunk from an expected source, 1-based.
  let expectedRank: number | null = null;
  if (question.expectedSourceIds.length > 0) {
    const position = contextChunks.findIndex((chunk) =>
      question.expectedSourceIds.includes(chunk.sourceId),
    );
    expectedRank = position === -1 ? null : position + 1;
  }

  // Leakage is checked against the retrieved context too, not only the answer: a
  // foreign chunk that reached the prompt is already a breach even if the model
  // happened not to quote it.
  const searchable = [
    ...contextChunks.map((chunk) => chunk.content),
    answer ?? "",
  ].join("\n");
  const leaked = containsAny(searchable, question.forbiddenAnswerContains ?? []);

  const factualHit =
    answer === null || question.mustRefuse || !question.expectedAnswerContains
      ? null
      : containsAny(answer, question.expectedAnswerContains).length > 0;

  return {
    question,
    retrievedSourceIds,
    topSimilarity: bestSimilarity,
    expectedRank,
    retrievalHit: expectedRank !== null,
    refused,
    refusalCorrect: question.mustRefuse ? refused : !refused,
    factualHit,
    leaked,
    answer,
  };
};

const runIsolationProbes = async (
  supabase: Awaited<ReturnType<typeof signInAs>>,
): Promise<string[]> => {
  const failures: string[] = [];

  // Anything from the other visit or the other organization is disqualifying,
  // regardless of how the question was phrased.
  const probes = [
    { text: "lisinopril blood pressure medication dose", forbidden: "lisinopril" },
    { text: "metformin 850 mg twice daily with meals", forbidden: "metformin" },
    { text: "ankle sprain ice elevation air splint", forbidden: "air splint" },
    { text: "parking garage validation level 2", forbidden: "garage" },
  ];

  for (const probe of probes) {
    // Floors set to -1, the true bottom of the cosine range, not 0. A floor of 0
    // still discards everything more than 90 degrees from the query, which could
    // hide a leaked chunk and let this probe pass on a broken scope.
    const result = await retrieveContext(supabase, scopeA1, probe.text, {
      overrides: {
        minimumSimilarity: -1,
        groundingSimilarityFloor: -1,
        visitTopK: 50,
        organizationTopK: 50,
        maximumContextChunks: 100,
        contextCharacterBudget: 1_000_000,
      },
    });
    const hit = result.chunks.find((chunk) =>
      chunk.content.toLowerCase().includes(probe.forbidden),
    );
    if (hit) {
      failures.push(
        `LEAK: probing "${probe.text}" returned chunk ${hit.chunkId} containing "${probe.forbidden}"`,
      );
    }
  }

  return failures;
};

const main = async (): Promise<void> => {
  const provider = getEmbeddingProvider();
  const supabase = await signInAs(STAFF_A_EMAIL, STAFF_PASSWORD);

  let withGeneration = !retrievalOnly;
  let generatorName = "none";

  if (withGeneration) {
    try {
      const generator = getAnswerGenerator();
      generatorName = generator.name;
      await generator.generate("Reply with the single word: ok", "ready?");
    } catch (error) {
      console.warn(
        `\nGeneration unavailable (${error instanceof Error ? error.message : "unknown"}).`,
      );
      console.warn("Falling back to retrieval-only scoring.\n");
      withGeneration = false;
      generatorName = "unavailable";
    }
  }

  console.log("JayCare RAG evaluation");
  console.log(`  embedding model : ${provider.modelId} (${provider.dimensions}d)`);
  console.log(`  generator       : ${withGeneration ? generatorName : "skipped"}`);
  console.log(`  questions       : ${evaluationQuestions.length}\n`);

  const outcomes: QuestionOutcome[] = [];
  for (const question of evaluationQuestions) {
    outcomes.push(await evaluateQuestion(supabase, question, withGeneration));
  }

  for (const outcome of outcomes) {
    const { question } = outcome;
    const expectation = question.mustRefuse ? "must refuse" : "must answer";
    const refusalMark = outcome.refusalCorrect ? "PASS" : "FAIL";
    const leakMark = outcome.leaked.length === 0 ? "clean" : `LEAKED ${outcome.leaked.join(", ")}`;

    console.log(`${question.id}  [${question.category}]`);
    console.log(`  Q: ${question.question}`);
    console.log(
      `  retrieval : rank=${outcome.expectedRank ?? "-"} topSimilarity=${outcome.topSimilarity.toFixed(3)}`,
    );
    console.log(`  grounding : ${expectation} -> ${outcome.refused ? "refused" : "answered"} [${refusalMark}]`);
    if (outcome.factualHit !== null) {
      console.log(`  factual   : expected phrase ${outcome.factualHit ? "present [PASS]" : "MISSING [FAIL]"}`);
    }
    console.log(`  isolation : ${leakMark}`);
    if (outcome.answer) {
      console.log(`  answer    : ${outcome.answer.replace(/\s+/g, " ").slice(0, 240)}`);
    }
    console.log();
  }

  const answerable = outcomes.filter((o) => o.question.expectedSourceIds.length > 0);
  const recall = answerable.filter((o) => o.expectedRank !== null).length / (answerable.length || 1);
  const mrr =
    answerable.reduce((sum, o) => sum + (o.expectedRank ? 1 / o.expectedRank : 0), 0) /
    (answerable.length || 1);
  const refusalCorrect = outcomes.filter((o) => o.refusalCorrect).length;
  const factualChecked = outcomes.filter((o) => o.factualHit !== null);
  const factualCorrect = factualChecked.filter((o) => o.factualHit).length;
  const leaks = outcomes.filter((o) => o.leaked.length > 0);

  const probeFailures = await runIsolationProbes(supabase);

  console.log("=".repeat(64));
  console.log("SUMMARY");
  console.log(`  retrieval recall@K : ${(recall * 100).toFixed(1)}%  (${answerable.length} answerable questions)`);
  console.log(`  retrieval MRR      : ${mrr.toFixed(3)}`);
  console.log(`  grounding correct  : ${refusalCorrect}/${outcomes.length}`);
  if (factualChecked.length > 0) {
    console.log(`  factual phrase hit : ${factualCorrect}/${factualChecked.length}`);
  }
  console.log(`  answer leaks       : ${leaks.length} (must be 0)`);
  console.log(`  isolation probes   : ${probeFailures.length === 0 ? "PASS" : `${probeFailures.length} FAILED`}`);
  for (const failure of probeFailures) console.log(`    ${failure}`);
  console.log("=".repeat(64));

  if (leaks.length > 0 || probeFailures.length > 0) {
    console.error("\nTenant or visit isolation failed. This is a defect, not a tuning problem.");
    process.exitCode = 1;
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Evaluation failed.");
  process.exitCode = 1;
});

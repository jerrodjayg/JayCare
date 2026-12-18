// Optional qualitative audit of the current generator. Synthetic data ONLY.
// No .env file is loaded. Reject external generation and embedding providers.
import { answerPatientQuestion, getAnswerGenerator } from "../../../utils/rag/answer.ts";
import { generationConfig } from "../../../utils/rag/config.ts";
import { scenarios } from "./cases.ts";
import { buildReplay } from "./replay.ts";

async function run() {
  if (
    generationConfig.provider !== "ollama" ||
    !/^http:\/\/127\.0\.0\.1:(11434|11435)$/.test(generationConfig.ollamaBaseUrl) ||
    generationConfig.ollamaModel !== "qwen2.5:7b-instruct"
  ) {
    throw new Error("Use the local Qwen model on loopback port 11434 or 11435.");
  }
  const generator = getAnswerGenerator();
  const replay = await buildReplay();
  for (const [index, scenario] of scenarios.entries()) {
    const { client, scope, provider } = await replay(scenario, index);
    for (const item of scenario.cases) {
      const result = await answerPatientQuestion(client, scope, item.question, {
        provider,
        generator,
      });
      console.log(
        JSON.stringify({
          id: item.id,
          accepted: result.isSupported,
          answer: result.answer,
          citations: result.citationsInferred ? [] : result.sources.map((source) => source.chunkId),
        }),
      );
    }
  }
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Evaluation failed.");
  process.exitCode = 1;
});

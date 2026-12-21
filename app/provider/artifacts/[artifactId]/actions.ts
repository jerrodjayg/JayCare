"use server";
import { getArtifact, sealArtifact, artifactWriter } from "@/utils/artifacts/server";
import { generationPrompt, validateSummary, SummarySizeError, type Summary } from "@/utils/artifacts/summary";
import { getAnswerGenerator } from "@/utils/rag/answer";

export async function generateSummary(id: string, section?: number): Promise<{ summary?: Summary; error?: string }> {
  try {
    const artifact = await getArtifact(id);
    const prompt = generationPrompt(artifact.visit);
    if (section !== undefined && (!Number.isInteger(section) || section < 0 || section > 5)) throw new Error("Invalid section");
    const generator = getAnswerGenerator(2400);
    if (generator.name === "extractive") throw new Error("Generation model required");
    const output = await generator.generate(prompt.system, prompt.user);
    const summary = validateSummary(JSON.parse(output.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "")));
    // Recheck authorization after the model request; no draft is automatically persisted.
    await getArtifact(id);
    return { summary };
  } catch { return { error: "Generation unavailable. Your saved draft is unchanged. Check model configuration and encounter evidence, then retry." }; }
}
export async function saveSummary(id: string, revision: number, value: unknown, approve: boolean) {
  try {
    if (!Number.isInteger(revision) || revision < 0 || typeof approve !== "boolean") throw new Error("Invalid input");
    const summary = validateSummary(value);
    if (!summary.some(s => s.text.trim())) throw new Error("Empty draft");
    if (approve && summary.some(s => !s.text.trim())) return { error: "Review every section before approval. Explicitly mark undocumented information instead of leaving a section blank." };
    const { binding } = await getArtifact(id);
    const { data, error } = await artifactWriter().rpc("save_artifact_summary", {
      artifact_id: id, actor_id: binding.userId, expected_revision: revision, summary_ciphertext: sealArtifact(id, summary, "summary"), approve,
    });
    if (error || typeof data !== "number") return { error: "Could not save. Access may have changed or a newer version exists. Reload before trying again." };
    return { revision: data, approved: approve };
  } catch (error) { return { error: error instanceof SummarySizeError ? error.message : "Summary could not be saved. Your edits remain on this screen." }; }
}

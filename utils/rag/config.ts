// Central RAG tuning surface.
//
// Every value here is deliberately configurable: the first-pass chunking and
// retrieval parameters are guesses until the evaluation harness produces real
// numbers, and sweeping them must not require code edits. Overrides are read
// from the environment so `scripts/rag/evaluate.ts` can run parameter sweeps.
//
// Server-only. None of these are NEXT_PUBLIC_, and this module must never be
// imported from a Client Component.

const readInteger = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const readFloat = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const chunkingConfig = {
  /** Preferred chunk size. Large enough to keep an instruction with its context,
   *  small enough that one retrieved chunk is mostly on-topic. */
  targetCharacters: readInteger("RAG_CHUNK_TARGET_CHARACTERS", 900),
  /** Context carried over from the previous chunk so an instruction split across
   *  a boundary is still retrievable from both sides. */
  overlapCharacters: readInteger("RAG_CHUNK_OVERLAP_CHARACTERS", 150),
  /** Below this, a trailing fragment is merged backwards instead of stored. Tiny
   *  chunks embed poorly and pollute the top-K. */
  minimumCharacters: readInteger("RAG_CHUNK_MINIMUM_CHARACTERS", 120),
  /** Hard ceiling. A single paragraph longer than this is split at sentence
   *  boundaries rather than stored whole. */
  maximumCharacters: readInteger("RAG_CHUNK_MAXIMUM_CHARACTERS", 1600),
} as const;

export const retrievalConfig = {
  /** Visit-scoped chunks requested per question. Higher than the organization
   *  budget because visit-specific facts take priority (task section 4). */
  visitTopK: readInteger("RAG_VISIT_TOP_K", 6),
  /** Approved organization-knowledge chunks requested per question. */
  organizationTopK: readInteger("RAG_ORGANIZATION_TOP_K", 4),
  /** Cosine-similarity floor. Chunks below this are treated as noise rather than
   *  weak evidence, which is what makes "I don't have that information" possible
   *  instead of an answer grounded in an unrelated chunk. */
  minimumSimilarity: readFloat("RAG_MINIMUM_SIMILARITY", 0.3),
  /** A question is treated as unsupported when nothing clears this bar, no
   *  matter how many low-scoring chunks came back. */
  groundingSimilarityFloor: readFloat("RAG_GROUNDING_FLOOR", 0.42),
  /** Upper bound on characters of retrieved context sent to the model. Data
   *  minimization: the model receives only what retrieval justified. */
  contextCharacterBudget: readInteger("RAG_CONTEXT_CHARACTER_BUDGET", 6000),
  /** Chunks finally passed to generation after cross-source ranking. */
  maximumContextChunks: readInteger("RAG_MAXIMUM_CONTEXT_CHUNKS", 8),
} as const;

/**
 * Visit-specific evidence outranks organization knowledge at equal similarity.
 * A patient asking about *their* medication should get their discharge
 * instructions, not the clinic's general medication leaflet. Applied as a score
 * multiplier during cross-source ranking rather than as a hard ordering, so a
 * strongly matching organization chunk can still outrank a weak visit chunk.
 */
export const sourcePriority = {
  visit: readFloat("RAG_VISIT_PRIORITY_WEIGHT", 1.15),
  organization: readFloat("RAG_ORGANIZATION_PRIORITY_WEIGHT", 1),
} as const;

export const generationConfig = {
  provider: process.env.RAG_GENERATION_PROVIDER ?? "ollama",
  ollamaModel: process.env.OLLAMA_MODEL ?? "qwen2.5:7b-instruct",
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434",
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5",
  maximumOutputTokens: readInteger("RAG_MAX_OUTPUT_TOKENS", 700),
  temperature: readFloat("RAG_TEMPERATURE", 0.2),
} as const;

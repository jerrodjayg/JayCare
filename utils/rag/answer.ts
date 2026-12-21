// Generation: retrieved context -> grounded patient answer + verified sources.
//
// SERVER ONLY. Model credentials are read here and must never reach the browser.
//
// The generator is an interface with three implementations so the rest of the
// pipeline is independent of which model runs:
//   - ollama     local open-source model; no key, no data egress (default)
//   - anthropic  Claude via the Messages API; set ANTHROPIC_API_KEY
//   - extractive no model at all; returns the top chunk verbatim, so the
//                retrieval and refusal plumbing can be tested with no runtime
//
// Refusal is enforced in code, not delegated to the model: when retrieval finds
// nothing above the grounding floor, no model is called at all. A model asked
// "answer only from context" with no context is a hallucination waiting to
// happen, so the cheapest safe move is not to ask it.

import { generationConfig } from "./config.ts";
import { AiPrivacyError, clinicalJsonRequest, safeClinicalOperation } from "../ai/privacy.ts";
import type { EmbeddingProvider } from "./embeddings.ts";
import type { RagClient, VisitScope } from "./ingest.ts";
import {
  UNSUPPORTED_ANSWER,
  buildSystemPrompt,
  buildUserPrompt,
  parseCitations,
  stripCitationMarkers,
} from "./prompt.ts";
import {
  retrieveContext,
  type RetrievalOptions,
  type RetrievedChunk,
  type SourceScope,
} from "./retrieval.ts";

export interface AnswerGenerator {
  readonly name: string;
  generate(systemPrompt: string, userPrompt: string): Promise<string>;
}

export type AnswerSource = {
  chunkId: string;
  sourceId: string;
  sourceScope: SourceScope;
  sourceType: string;
  similarity: number;
};

export type AnswerResult = {
  answer: string;
  sources: AnswerSource[];
  /** True when `sources` is the retrieved context rather than what the model
   *  explicitly cited. Present so a UI never overstates provenance. */
  citationsInferred: boolean;
  isSupported: boolean;
  bestSimilarity: number;
  embeddingModel: string;
  generatorName: string;
  /** Everything retrieval considered, for evaluation. Not for patient display. */
  retrieved: RetrievedChunk[];
  /** The chunks actually placed in the prompt, in rank order. Exposed so the
   *  evaluation harness can score retrieval from the SAME call that produced the
   *  answer instead of retrieving a second time. */
  contextChunks: RetrievedChunk[];
};

class OllamaGenerator implements AnswerGenerator {
  readonly name: string;
  // Fields are declared and assigned explicitly rather than using TypeScript
  // parameter properties, which Node's type stripping cannot erase.
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly maximumOutputTokens: number;

  constructor(baseUrl: string, model: string, maximumOutputTokens: number) {
    this.maximumOutputTokens = maximumOutputTokens;
    // The prompt carries patient context. A remote plaintext Ollama host would
    // put it on the wire unencrypted, so fail closed rather than trusting the
    // operator to have set a safe URL.
    let parsed: URL;
    try { parsed = new URL(baseUrl); } catch { throw new AiPrivacyError(); }
    const isLoopback = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(parsed.hostname);
    if (parsed.protocol !== "https:" && !isLoopback) {
      throw new AiPrivacyError();
    }
    this.baseUrl = baseUrl;
    this.model = model;
    this.name = `ollama:${model}`;
  }

  async generate(systemPrompt: string, userPrompt: string): Promise<string> {
    return safeClinicalOperation(async () => {
    const payload = await clinicalJsonRequest({ provider: "ollama", endpoint: new URL("/api/chat", this.baseUrl).href, model: this.model }, {
      method: "POST",
      signal: AbortSignal.timeout(60000),
      redirect: "error",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        options: {
          temperature: generationConfig.temperature,
          num_predict: this.maximumOutputTokens,
        },
      }),
    });

    const content = (payload as { message?: { content?: string } }).message?.content?.trim();
    if (!content) throw new Error("Ollama returned an empty response.");
    return content;
    });
  }
}

class AnthropicGenerator implements AnswerGenerator {
  readonly name: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly maximumOutputTokens: number;

  constructor(apiKey: string, model: string, maximumOutputTokens: number) {
    this.maximumOutputTokens = maximumOutputTokens;
    this.apiKey = apiKey;
    this.model = model;
    this.name = `anthropic:${model}`;
  }

  async generate(systemPrompt: string, userPrompt: string): Promise<string> {
    return safeClinicalOperation(async () => {
    const payload = await clinicalJsonRequest({ provider: "anthropic", endpoint: "https://api.anthropic.com/v1/messages", model: this.model }, {
      method: "POST",
      signal: AbortSignal.timeout(60000),
      redirect: "error",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: this.maximumOutputTokens,
        temperature: generationConfig.temperature,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    const content = ((payload as {
      content?: { type: string; text?: string }[];
    }).content ?? [])
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("")
      .trim();
    if (!content) throw new Error("Claude returned an empty response.");
    return content;
    });
  }
}

/** No model. Echoes the strongest chunk so the surrounding pipeline — retrieval,
 *  refusal, citation mapping, persistence — can be exercised with no runtime. */
class ExtractiveGenerator implements AnswerGenerator {
  readonly name = "extractive";

  async generate(_systemPrompt: string, userPrompt: string): Promise<string> {
    // Matches on `includes`, not `startsWith`: the block holding [S1] is the
    // first one, which is prefixed with "CONTEXT:\n", so startsWith never fired
    // and this generator silently refused every question.
    const block = userPrompt.split("\n\n").find((candidate) => candidate.includes("[S1]"));
    if (!block) return UNSUPPORTED_ANSWER;
    const body = block.slice(block.indexOf("[S1]")).split("\n").slice(1).join(" ").trim();
    return body === "" ? UNSUPPORTED_ANSWER : `${body} [S1]`;
  }
}

/** Builds the no-model generator directly. `generationConfig` is captured at
 *  module load, so selecting this through the environment is not possible once
 *  the module is imported. */
export const createExtractiveGenerator = (): AnswerGenerator => new ExtractiveGenerator();

export const getAnswerGenerator = (maximumOutputTokens = generationConfig.maximumOutputTokens): AnswerGenerator => {
  switch (generationConfig.provider) {
    case "ollama":
      return new OllamaGenerator(generationConfig.ollamaBaseUrl, generationConfig.ollamaModel, maximumOutputTokens);
    case "anthropic": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) {
        throw new Error("ANTHROPIC_API_KEY is required for the anthropic generation provider.");
      }
      return new AnthropicGenerator(apiKey, generationConfig.anthropicModel, maximumOutputTokens);
    }
    case "extractive":
      return new ExtractiveGenerator();
    default:
      throw new Error("Unknown generation provider.");
  }
};

/**
 * Recognizes a refusal despite cosmetic wrapping.
 *
 * A model that emits the refusal in quotes, with a trailing newline, or behind
 * an apology is still refusing. Treating that as an answer would attach real
 * citations to a non-answer, so the comparison is deliberately forgiving:
 * over-detecting a refusal costs a wasted turn, under-detecting it publishes a
 * false provenance claim in a patient's record.
 */
const isRefusal = (answer: string): boolean => {
  const normalized = answer
    .toLowerCase()
    .replace(/["'“”‘’]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const target = UNSUPPORTED_ANSWER.toLowerCase().replace(/\s+/g, " ").trim();
  return normalized.includes(target);
};

const toAnswerSource = (chunk: RetrievedChunk): AnswerSource => ({
  chunkId: chunk.chunkId,
  sourceId: chunk.sourceId,
  sourceScope: chunk.sourceScope,
  sourceType: chunk.sourceType,
  similarity: chunk.similarity,
});

/**
 * Full pipeline: retrieve, then generate only if the evidence justifies it.
 */
export const answerPatientQuestion = async (
  supabase: RagClient,
  scope: VisitScope,
  question: string,
  options: {
    generator?: AnswerGenerator;
    retrieval?: Partial<RetrievalOptions>;
    provider?: EmbeddingProvider;
  } = {},
): Promise<AnswerResult> => {
  const retrieval = await retrieveContext(supabase, scope, question, {
    overrides: options.retrieval,
    provider: options.provider,
  });

  if (!retrieval.isSupported || retrieval.chunks.length === 0) {
    // The generator is resolved only on the answering path. Building it first
    // would make a question that should be SAFELY REFUSED throw instead,
    // whenever the configured provider is missing its credentials.
    return {
      answer: UNSUPPORTED_ANSWER,
      sources: [],
      citationsInferred: false,
      isSupported: false,
      bestSimilarity: retrieval.bestSimilarity,
      embeddingModel: retrieval.embeddingModel,
      generatorName: options.generator?.name ?? "not invoked",
      retrieved: retrieval.candidates,
      contextChunks: retrieval.chunks,
    };
  }

  const generator = options.generator ?? getAnswerGenerator();

  // The NORMALIZED question, never the caller's raw string: the raw one is not
  // length-bounded after whitespace collapsing and can carry newlines and forged
  // [S#] markers that would let a question inject a fake context block and have
  // it cited as if it were a real chunk.
  const raw = await generator.generate(
    buildSystemPrompt(),
    buildUserPrompt(retrieval.normalizedQuestion, retrieval.chunks),
  );

  const cited = parseCitations(raw, retrieval.chunks);
  const answer = stripCitationMarkers(raw);

  // A model can still decide the context is insufficient. Honour that verdict.
  //
  // Compared loosely on purpose. Exact equality missed a refusal wrapped in
  // quotes or prefixed with "I'm sorry.", and a refusal the code fails to
  // recognise is returned as a SUPPORTED answer citing every retrieved chunk —
  // a false provenance claim attached to a non-answer.
  const modelRefused = isRefusal(answer);

  return {
    answer,
    // Fall back to the retrieved set when the model cited nothing parseable, so
    // an answer is never returned with no provenance.
    sources: modelRefused
      ? []
      : (cited.length > 0 ? cited : retrieval.chunks).map(toAnswerSource),
    // True when attribution is "the context we supplied" rather than "what the
    // model said it used". A UI should say "based on" rather than "cited".
    citationsInferred: !modelRefused && cited.length === 0,
    isSupported: !modelRefused,
    bestSimilarity: retrieval.bestSimilarity,
    embeddingModel: retrieval.embeddingModel,
    generatorName: generator.name,
    retrieved: retrieval.candidates,
    contextChunks: retrieval.chunks,
  };
};

/**
 * Persists an assistant message and its citations.
 *
 * Applies the tenancy check that message_sources cannot enforce itself: its
 * chunk_id is polymorphic with no foreign key, and its RLS policy verifies
 * access to the message but never that the cited chunk belongs to the same
 * organization and visit. Every chunk ID is re-read through the caller's RLS
 * client and matched against the conversation's scope before it is stored.
 *
 * This secures THIS code path only. The database gap is still open: authenticated
 * staff retain a direct INSERT grant on message_sources, so a client bypassing
 * this function could still store a citation pointing at another visit's chunk.
 * Closing that needs a database-level constraint or trigger plus removal of the
 * direct grant — see docs/RAG_Architecture.md known weakness 7.
 *
 * Not transactional: the message is inserted before its citations, so a failure
 * in between leaves a stored answer with no provenance. Moving both writes into
 * one RPC is the fix.
 */
export const persistAnswer = async (
  supabase: RagClient,
  scope: VisitScope,
  conversationId: string,
  result: AnswerResult,
): Promise<{ messageId: string; storedSources: number }> => {
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select("id, organization_id, patient_id, visit_id")
    .eq("id", conversationId)
    .single();

  if (conversationError || !conversation) {
    throw new Error(`Conversation ${conversationId} could not be read.`);
  }
  if (
    conversation.organization_id !== scope.organizationId ||
    conversation.patient_id !== scope.patientId ||
    conversation.visit_id !== scope.visitId
  ) {
    throw new Error(`Conversation ${conversationId} does not belong to the requested visit.`);
  }

  const validated = await validateSources(supabase, scope, result.sources);

  const { data: message, error: messageError } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender: "assistant",
      content: result.answer,
    })
    .select("id")
    .single();

  if (messageError || !message) {
    throw new Error("Assistant message could not be stored.");
  }

  if (validated.length > 0) {
    const { error: sourcesError } = await supabase.from("message_sources").insert(
      validated.map((source) => ({
        message_id: message.id,
        chunk_id: source.chunkId,
        source_scope: source.sourceScope,
        // The column is constrained to 0..1; cosine similarity can fall slightly
        // outside that for unrelated text, so clamp rather than fail the insert.
        relevance_score: Math.min(Math.max(source.similarity, 0), 1),
      })),
    );
    if (sourcesError) {
      throw new Error(`Message sources could not be stored: ${sourcesError.code ?? "unknown"}.`);
    }
  }

  return { messageId: message.id, storedSources: validated.length };
};

/** Re-reads each cited chunk and keeps only those genuinely inside this visit's
 *  scope. Anything that cannot be confirmed is dropped, never stored. */
const validateSources = async (
  supabase: RagClient,
  scope: VisitScope,
  sources: AnswerSource[],
): Promise<AnswerSource[]> => {
  const visitChunkIds = sources.filter((s) => s.sourceScope === "visit").map((s) => s.chunkId);
  const organizationChunkIds = sources
    .filter((s) => s.sourceScope === "organization")
    .map((s) => s.chunkId);

  // Keyed by scope AND id, not id alone: confirming a chunk in one table must
  // not whitelist an entry that claims the same id under the other scope.
  const confirmed = new Set<string>();
  const key = (sourceScope: SourceScope, chunkId: string) => `${sourceScope}:${chunkId}`;

  if (visitChunkIds.length > 0) {
    const { data, error } = await supabase
      .from("document_chunks")
      .select("id")
      .in("id", visitChunkIds)
      .eq("organization_id", scope.organizationId)
      .eq("patient_id", scope.patientId)
      .eq("visit_id", scope.visitId);
    if (error) throw new Error("Cited visit chunks could not be validated.");
    for (const row of data ?? []) confirmed.add(key("visit", row.id));
  }

  if (organizationChunkIds.length > 0) {
    // Re-checks approval as well as tenancy: a document unapproved between
    // retrieval and persistence must not be recorded as a supporting source.
    const { data, error } = await supabase
      .from("organization_chunks")
      .select("id, organization_sources!inner(approved_at)")
      .in("id", organizationChunkIds)
      .eq("organization_id", scope.organizationId)
      .not("organization_sources.approved_at", "is", null);
    if (error) throw new Error("Cited organization chunks could not be validated.");
    for (const row of data ?? []) confirmed.add(key("organization", row.id));
  }

  return sources.filter((source) => confirmed.has(key(source.sourceScope, source.chunkId)));
};

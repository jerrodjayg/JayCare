// Grounding prompt construction and citation parsing.
//
// Context chunks are presented with explicit [S1], [S2] labels and the model is
// required to cite the labels it used. That turns source attribution from "here
// is everything retrieval returned" into "here is what the answer actually
// relied on", which is the difference between a plausible citation list and a
// true one.

import type { RetrievedChunk } from "./retrieval.ts";

/** Returned verbatim when retrieval found nothing that clears the grounding
 *  floor. Copy is provisional; the behaviour it encodes is not. */
export const UNSUPPORTED_ANSWER =
  "The information available from this visit does not answer that question. " +
  "Please contact your care team for clarification.";

export const buildSystemPrompt = (): string =>
  [
    "You are JayCare, a post-visit assistant that helps a patient understand their own recent healthcare visit.",
    "",
    "Answer ONLY from the CONTEXT provided in the user message. The context is the patient's own visit information and approved information from their healthcare organization.",
    "",
    "Rules:",
    "1. Never state a fact that is not present in the context. Do not fill gaps with general medical knowledge.",
    "2. When the context does not contain the answer, reply with exactly: \"" + UNSUPPORTED_ANSWER + "\"",
    "3. Prefer information from this patient's own visit over general organization information whenever both are relevant. Never replace a specific instruction from this visit with generic advice.",
    "4. Do not diagnose, do not recommend a treatment, and do not change any dose, medication, or instruction. If asked to, say that only their care team can advise on that.",
    "5. Write for a patient: plain language, no clinical jargon, two to four sentences. Do not add greetings or sign-offs.",
    "6. Cite the context you used by appending its labels, for example [S1] or [S2][S4]. Cite only labels you actually used.",
    "7. If the question suggests a medical emergency, tell them to seek immediate medical care or call emergency services.",
  ].join("\n");

/**
 * Neutralizes citation markers inside untrusted text.
 *
 * Labels are positional, so an in-range `[S2]` occurring inside a document would
 * resolve to a real chunk ID and hand authentic provenance to injected text.
 * Source text originates from EHR exports and uploaded documents, so it is not
 * trusted input.
 */
const escapeCitationMarkers = (text: string): string =>
  text.replace(/\[\s*S\s*(\d{1,2})\s*\]/gi, "(S$1)");

/** Renders retrieved chunks as labelled context. The label index is 1-based and
 *  positional: label i corresponds to chunks[i - 1]. */
export const buildContextBlock = (chunks: RetrievedChunk[]): string =>
  chunks
    .map((chunk, index) => {
      const origin =
        chunk.sourceScope === "visit"
          ? `This patient's visit — ${chunk.sourceType}`
          : `${escapeCitationMarkers(chunk.title ?? "Organization information")} — ${chunk.sourceType}`;
      return `[S${index + 1}] (${origin})\n${escapeCitationMarkers(chunk.content)}`;
    })
    .join("\n\n");

export const buildUserPrompt = (question: string, chunks: RetrievedChunk[]): string =>
  [
    "CONTEXT:",
    chunks.length > 0 ? buildContextBlock(chunks) : "(no relevant information was found)",
    "",
    "PATIENT QUESTION:",
    question,
  ].join("\n");

/**
 * Maps the [S#] labels the model emitted back to chunk IDs.
 *
 * Out-of-range labels are dropped rather than trusted — a model that invents
 * [S9] against four chunks must not be able to fabricate a citation. When the
 * model cited nothing usable, callers fall back to the retrieved set so an
 * answer is never returned with no provenance at all.
 */
export const parseCitations = (
  answer: string,
  chunks: RetrievedChunk[],
): RetrievedChunk[] => {
  const cited = new Set<number>();
  for (const match of answer.matchAll(/\[S(\d{1,2})\]/g)) {
    const index = Number.parseInt(match[1], 10) - 1;
    if (index >= 0 && index < chunks.length) cited.add(index);
  }
  return [...cited].sort((left, right) => left - right).map((index) => chunks[index]);
};

/** Strips the [S#] markers for display while leaving the parsed citations intact. */
export const stripCitationMarkers = (answer: string): string =>
  answer
    .replace(/\s*\[S\d{1,2}\]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

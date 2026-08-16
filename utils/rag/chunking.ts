// Deterministic, offset-exact chunking.
//
// Strategy, in priority order:
//   1. Prefer splitting at paragraph then sentence boundaries, so a chunk reads
//      as a coherent unit of meaning, and never split mid-word — except for a
//      single token longer than the ceiling, which has no boundary to split on.
//   2. Carry overlap from the previous chunk, so an instruction that straddles a
//      boundary ("take one tablet / every 8 hours with food") stays retrievable.
//   3. Merge a runt trailing fragment backwards rather than storing it. Very
//      short chunks embed toward noise and crowd out real evidence in the top-K.
//
// On the ceiling: maximumCharacters bounds the CORE of a chunk. Emitted content
// can exceed it by up to overlapCharacters, because overlap is prepended context.
// A runt that cannot merge in either direction without breaching the ceiling is
// kept as-is — an oversized chunk is worse than a small one, since embedding
// models silently truncate and the overflow would be indexed as nothing.
//
// Every chunk carries exact [startOffset, endOffset) into the normalized source
// text, so a citation can be resolved back to its precise span. Only chunkIndex
// is persisted today (the schema has no offset columns), but the offsets make
// retrieval failures debuggable during evaluation.
//
// Deliberately dumb about clinical structure. Section-aware or semantic chunking
// may well beat this, but per the task brief the point is a reasonable baseline
// that the evaluation harness can then measure alternatives against.

import { chunkingConfig } from "./config.ts";

export type ChunkingOptions = {
  targetCharacters: number;
  overlapCharacters: number;
  minimumCharacters: number;
  maximumCharacters: number;
};

export type SourceChunk = {
  content: string;
  chunkIndex: number;
  startOffset: number;
  endOffset: number;
};

type TextSpan = { start: number; end: number };

/**
 * Collapses the whitespace noise that survives PDF and EHR text extraction, so
 * chunk boundaries and offsets are stable across re-ingestion of the same
 * document. Runs before offsets are computed, so offsets refer to normalized text.
 */
export const normalizeSourceText = (raw: string): string =>
  raw
    .replace(/\r\n?/g, "\n")
    // Non-breaking and typographic spaces survive PDF extraction and would
    // otherwise defeat the \s word-boundary checks used below.
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const splitOnPattern = (
  text: string,
  span: TextSpan,
  pattern: RegExp,
): TextSpan[] => {
  const spans: TextSpan[] = [];
  const scoped = text.slice(span.start, span.end);
  const matcher = new RegExp(pattern.source, "g");
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = matcher.exec(scoped)) !== null) {
    const end = match.index + match[0].length;
    if (end > cursor) spans.push({ start: span.start + cursor, end: span.start + end });
    cursor = end;
    if (matcher.lastIndex === match.index) matcher.lastIndex += 1;
  }
  if (cursor < scoped.length) spans.push({ start: span.start + cursor, end: span.end });

  return spans.length > 0 ? spans : [span];
};

/** Splits a span until every piece fits within the ceiling: paragraphs, then
 *  sentences and list items, then finally word boundaries. */
const refineSpan = (text: string, span: TextSpan, rawMaximum: number): TextSpan[] => {
  // A non-positive ceiling would make the word-splitting loop below fail to
  // advance and spin forever. Callers get their ceiling clamped, not a hang.
  const maximum = Math.max(1, rawMaximum);
  if (span.end - span.start <= maximum) return [span];

  const sentences = splitOnPattern(text, span, /(?<=[.!?])[ \t]+|\n/);
  if (sentences.length > 1) {
    return sentences.flatMap((sentence) => refineSpan(text, sentence, maximum));
  }

  // A single run with no sentence or line break. Split at word boundaries.
  const pieces: TextSpan[] = [];
  let start = span.start;
  while (span.end - start > maximum) {
    let cut = start + maximum;
    while (cut > start && !/\s/.test(text[cut])) cut -= 1;
    if (cut === start) cut = start + maximum;
    pieces.push({ start, end: cut });
    start = cut;
  }
  if (start < span.end) pieces.push({ start, end: span.end });
  return pieces;
};

const buildUnits = (text: string, maximum: number): TextSpan[] => {
  const paragraphs = splitOnPattern(text, { start: 0, end: text.length }, /\n{2,}/);
  return paragraphs.flatMap((paragraph) => refineSpan(text, paragraph, maximum));
};

/**
 * Splits source text into overlapping, traceable chunks.
 *
 * Returns [] for blank input rather than throwing, so callers can ingest a
 * source with an empty section without special-casing it.
 */
export const chunkSourceText = (
  raw: string,
  overrides: Partial<ChunkingOptions> = {},
): SourceChunk[] => {
  const options: ChunkingOptions = { ...chunkingConfig, ...overrides };
  const text = normalizeSourceText(raw);
  if (text === "") return [];

  const units = buildUnits(text, options.maximumCharacters);

  // Pack units greedily up to the target size.
  const cores: TextSpan[] = [];
  let current: TextSpan | null = null;
  for (const unit of units) {
    if (!current) {
      current = { ...unit };
      continue;
    }
    if (unit.end - current.start <= options.targetCharacters) {
      current.end = unit.end;
    } else {
      cores.push(current);
      current = { ...unit };
    }
  }
  if (current) cores.push(current);

  // Fold runts into a neighbour, but never past the ceiling. This runs over
  // every core, not just the tail: a 10-character chunk wastes a top-K slot
  // wherever it occurs, and merging blind is how a "hard maximum" quietly
  // becomes maximum + minimum. Iterates backwards so splicing cannot skip an
  // element, and stops at one core so a short document still yields a chunk.
  for (let index = cores.length - 1; index >= 0 && cores.length > 1; index -= 1) {
    const core = cores[index];
    if (core.end - core.start >= options.minimumCharacters) continue;

    const previous = index > 0 ? cores[index - 1] : null;
    const next = index < cores.length - 1 ? cores[index + 1] : null;

    if (previous && core.end - previous.start <= options.maximumCharacters) {
      previous.end = core.end;
      cores.splice(index, 1);
    } else if (next && next.end - core.start <= options.maximumCharacters) {
      next.start = core.start;
      cores.splice(index, 1);
    }
    // Otherwise the runt is kept: merging either way would breach the ceiling,
    // and an oversized chunk is worse than a small one.
  }

  return cores
    .map((core, index) => {
      let start = core.start;
      if (index > 0 && options.overlapCharacters > 0) {
        // Overlap is capped by the previous chunk's own length, so a chunk can
        // never swallow its predecessor whole and produce two near-identical
        // vectors competing for the same top-K slots.
        const previousStart = cores[index - 1].start;
        const available = Math.max(0, core.start - previousStart - 1);
        start = core.start - Math.min(options.overlapCharacters, available);
        // Walk forward to a word boundary so overlap never begins mid-word.
        while (start < core.start && !/\s/.test(text[start - 1] ?? " ")) start += 1;
      }

      const slice = text.slice(start, core.end);
      const leading = slice.length - slice.trimStart().length;
      const content = slice.trim();

      return {
        content,
        chunkIndex: index,
        startOffset: start + leading,
        endOffset: start + leading + content.length,
      };
    })
    .filter((chunk) => chunk.content !== "")
    // Re-index after any filtering so chunk_index stays gap-free, which the
    // unique (source_id, chunk_index) constraint depends on.
    .map((chunk, index) => ({ ...chunk, chunkIndex: index }));
};

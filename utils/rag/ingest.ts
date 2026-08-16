// Ingestion: approved source text -> chunks -> vectors -> chunk tables.
//
// SERVER ONLY.
//
// Every write goes through the caller's RLS-enforced Supabase client, so
// ingestion can only ever touch organizations the caller belongs to. On top of
// that, each function re-verifies that the fetched row's tenancy matches the
// identifiers the caller passed: RLS stops cross-organization writes, but it
// would happily let a caller attach chunks to the wrong visit inside their own
// organization, and that is exactly the mistake this pipeline must not make.
//
// Ingestion is idempotent per (source, embedding model). Re-ingesting replaces
// that model's chunks and leaves any other model's vectors untouched.

import type { SupabaseClient } from "@supabase/supabase-js";

import { chunkSourceText, type ChunkingOptions } from "./chunking.ts";
import { getEmbeddingProvider } from "./embeddings.ts";

export type RagClient = SupabaseClient;

/** Marks the visit_sources row that mirrors summaries.content. Using a normal
 *  visit source is what makes the summary both searchable and citable through
 *  message_sources, which only understands chunk IDs. */
export const VISIT_SUMMARY_SOURCE_TYPE = "visit_summary";

export type IngestionResult = {
  sourceId: string;
  chunksStored: number;
  embeddingModel: string;
};

export type VisitScope = {
  organizationId: string;
  patientId: string;
  visitId: string;
};

const INSERT_BATCH_SIZE = 100;

/** Vectors are sent as their pgvector text form rather than a bare JSON array so
 *  the value PostgREST hands to Postgres is unambiguous. Array.from first:
 *  JSON.stringify on a typed array yields `{"0":…}`, not `[…]`, and a provider
 *  returning a Float32Array would otherwise write silent garbage. */
const toVectorLiteral = (vector: number[]): string => JSON.stringify(Array.from(vector));

const assertMatchesScope = (
  row: { organization_id: string; patient_id: string; visit_id: string },
  scope: VisitScope,
  sourceId: string,
): void => {
  if (
    row.organization_id !== scope.organizationId ||
    row.patient_id !== scope.patientId ||
    row.visit_id !== scope.visitId
  ) {
    // Identifiers only. Never echo the source text into an error.
    throw new Error(`Visit source ${sourceId} does not belong to the requested visit.`);
  }
};

/**
 * Chunks, embeds, and stores one visit source (discharge document, visit note,
 * mirrored summary, ...). Returns the number of chunks written.
 */
export const ingestVisitSource = async (
  supabase: RagClient,
  scope: VisitScope,
  visitSourceId: string,
  chunkingOverrides: Partial<ChunkingOptions> = {},
): Promise<IngestionResult> => {
  const provider = getEmbeddingProvider();

  const { data: source, error: fetchError } = await supabase
    .from("visit_sources")
    .select("id, organization_id, patient_id, visit_id, source_text")
    .eq("id", visitSourceId)
    .single();

  if (fetchError || !source) {
    throw new Error(`Visit source ${visitSourceId} could not be read.`);
  }
  assertMatchesScope(source, scope, visitSourceId);

  const chunks = chunkSourceText(source.source_text, chunkingOverrides);
  if (chunks.length === 0) {
    return { sourceId: visitSourceId, chunksStored: 0, embeddingModel: provider.modelId };
  }

  const vectors = await provider.embedDocuments(chunks.map((chunk) => chunk.content));

  // Replace this model's previous chunks. Not transactional with the insert
  // below: a crash between the two leaves the source unembedded, which
  // re-running ingestion repairs. Losing chunks is recoverable; storing stale
  // ones alongside fresh ones would silently corrupt retrieval.
  const { error: deleteError } = await supabase
    .from("document_chunks")
    .delete()
    .eq("visit_source_id", visitSourceId)
    .eq("embedding_model", provider.modelId);

  if (deleteError) {
    throw new Error(`Could not clear existing chunks for visit source ${visitSourceId}.`);
  }

  const rows = chunks.map((chunk, index) => ({
    organization_id: scope.organizationId,
    patient_id: scope.patientId,
    visit_id: scope.visitId,
    visit_source_id: visitSourceId,
    content: chunk.content,
    embedding: toVectorLiteral(vectors[index]),
    chunk_index: chunk.chunkIndex,
    embedding_model: provider.modelId,
  }));

  for (let start = 0; start < rows.length; start += INSERT_BATCH_SIZE) {
    const { error: insertError } = await supabase
      .from("document_chunks")
      .insert(rows.slice(start, start + INSERT_BATCH_SIZE));
    if (insertError) {
      throw new Error(
        `Could not store chunks for visit source ${visitSourceId}: ${insertError.code ?? "unknown"}.`,
      );
    }
  }

  return {
    sourceId: visitSourceId,
    chunksStored: rows.length,
    embeddingModel: provider.modelId,
  };
};

/**
 * Chunks, embeds, and stores one organization source.
 *
 * Ingestion deliberately does not check approval: unapproved knowledge may be
 * indexed, it just must never be *retrieved*. That gate lives in
 * match_organization_chunks so approving a document does not require re-ingestion.
 */
export const ingestOrganizationSource = async (
  supabase: RagClient,
  organizationId: string,
  organizationSourceId: string,
  chunkingOverrides: Partial<ChunkingOptions> = {},
): Promise<IngestionResult> => {
  const provider = getEmbeddingProvider();

  const { data: source, error: fetchError } = await supabase
    .from("organization_sources")
    .select("id, organization_id, source_text")
    .eq("id", organizationSourceId)
    .single();

  if (fetchError || !source) {
    throw new Error(`Organization source ${organizationSourceId} could not be read.`);
  }
  if (source.organization_id !== organizationId) {
    throw new Error(
      `Organization source ${organizationSourceId} does not belong to the requested organization.`,
    );
  }

  const chunks = chunkSourceText(source.source_text, chunkingOverrides);
  if (chunks.length === 0) {
    return { sourceId: organizationSourceId, chunksStored: 0, embeddingModel: provider.modelId };
  }

  const vectors = await provider.embedDocuments(chunks.map((chunk) => chunk.content));

  const { error: deleteError } = await supabase
    .from("organization_chunks")
    .delete()
    .eq("organization_source_id", organizationSourceId)
    .eq("embedding_model", provider.modelId);

  if (deleteError) {
    throw new Error(`Could not clear existing chunks for source ${organizationSourceId}.`);
  }

  const rows = chunks.map((chunk, index) => ({
    organization_id: organizationId,
    organization_source_id: organizationSourceId,
    content: chunk.content,
    embedding: toVectorLiteral(vectors[index]),
    chunk_index: chunk.chunkIndex,
    embedding_model: provider.modelId,
  }));

  for (let start = 0; start < rows.length; start += INSERT_BATCH_SIZE) {
    const { error: insertError } = await supabase
      .from("organization_chunks")
      .insert(rows.slice(start, start + INSERT_BATCH_SIZE));
    if (insertError) {
      throw new Error(
        `Could not store chunks for source ${organizationSourceId}: ${insertError.code ?? "unknown"}.`,
      );
    }
  }

  return {
    sourceId: organizationSourceId,
    chunksStored: rows.length,
    embeddingModel: provider.modelId,
  };
};

/**
 * Mirrors the visit summary into a `visit_summary` visit source and ingests it.
 *
 * The summary lives in `summaries.content`, which has no embedding and cannot be
 * cited through `message_sources` (that table stores only chunk IDs). Mirroring
 * it into an ordinary visit source makes it retrievable and citable with no
 * schema change. The cost is one duplicated copy of the summary text, so the
 * mirror is updated in place rather than appended, and re-running this after a
 * provider edits the summary re-syncs both the text and its vectors.
 */
export const ingestVisitSummary = async (
  supabase: RagClient,
  scope: VisitScope,
  chunkingOverrides: Partial<ChunkingOptions> = {},
): Promise<IngestionResult | null> => {
  const { data: summary, error: summaryError } = await supabase
    .from("summaries")
    .select("id, organization_id, patient_id, visit_id, content")
    .eq("visit_id", scope.visitId)
    .maybeSingle();

  if (summaryError) {
    throw new Error(`Summary for visit ${scope.visitId} could not be read.`);
  }
  if (!summary) return null;
  assertMatchesScope(summary, scope, `summary for visit ${scope.visitId}`);

  const { data: existing, error: existingError } = await supabase
    .from("visit_sources")
    .select("id")
    .eq("visit_id", scope.visitId)
    .eq("source_type", VISIT_SUMMARY_SOURCE_TYPE)
    .maybeSingle();

  if (existingError) {
    throw new Error(`Could not look up the summary mirror for visit ${scope.visitId}.`);
  }

  let visitSourceId: string;

  if (existing) {
    visitSourceId = existing.id;
    const { error: updateError } = await supabase
      .from("visit_sources")
      .update({ source_text: summary.content })
      .eq("id", visitSourceId);
    if (updateError) {
      throw new Error(`Could not refresh the summary mirror for visit ${scope.visitId}.`);
    }
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from("visit_sources")
      .insert({
        organization_id: scope.organizationId,
        patient_id: scope.patientId,
        visit_id: scope.visitId,
        source_type: VISIT_SUMMARY_SOURCE_TYPE,
        source_text: summary.content,
      })
      .select("id")
      .single();
    if (insertError || !inserted) {
      throw new Error(`Could not create the summary mirror for visit ${scope.visitId}.`);
    }
    visitSourceId = inserted.id;
  }

  return ingestVisitSource(supabase, scope, visitSourceId, chunkingOverrides);
};

/** Ingests every source attached to a visit, including the mirrored summary. */
export const ingestVisit = async (
  supabase: RagClient,
  scope: VisitScope,
  chunkingOverrides: Partial<ChunkingOptions> = {},
): Promise<IngestionResult[]> => {
  const summaryResult = await ingestVisitSummary(supabase, scope, chunkingOverrides);

  const { data: sources, error } = await supabase
    .from("visit_sources")
    .select("id")
    .eq("organization_id", scope.organizationId)
    .eq("visit_id", scope.visitId)
    .neq("source_type", VISIT_SUMMARY_SOURCE_TYPE);

  if (error) {
    throw new Error(`Could not list sources for visit ${scope.visitId}.`);
  }

  const results: IngestionResult[] = summaryResult ? [summaryResult] : [];
  for (const source of sources ?? []) {
    results.push(await ingestVisitSource(supabase, scope, source.id, chunkingOverrides));
  }
  return results;
};

-- RAG ingestion and retrieval support.
--
-- 1. Organization knowledge gains an explicit approval state so retrieval can
--    distinguish approved patient-facing knowledge from merely uploaded text.
--    Mirrors the existing summaries.sent_by/sent_at pairing convention.
--
-- 2. Chunks record which embedding model produced their vector. The embedding
--    columns stay dimensionless on purpose: JayCare has not committed to a final
--    embedding model, and different models emit different dimensions. Tagging
--    each vector with its model lets two models coexist in the same table so
--    their retrieval quality can be compared on one corpus. Retrieval never
--    compares vectors across models, which would raise a dimension-mismatch
--    error at query time.
--
--    Consequence: no HNSW/IVFFlat index yet, because pgvector requires a fixed
--    vector(N) dimension to build one. Searches are exact scans already narrowed
--    by organization/visit, which is acceptable at current scale. Once a model is
--    locked in, a follow-up migration should pin the dimension and add an index.
--
-- 3. Scoped similarity-search functions. These are SECURITY INVOKER (the
--    default) so row level security still applies to the calling user, and they
--    additionally require explicit organization/visit predicates: RLS blocks
--    cross-organization reads, but it does NOT prevent mixing two visits inside
--    one organization, so that boundary is enforced here.

-- The `vector` parameter types in the CREATE FUNCTION signatures and in the
-- GRANT/REVOKE argument lists are resolved with the SESSION search_path at
-- migration time, not with the per-function pinned search_path. pgvector
-- currently lands in public, but Supabase recommends installing extensions into
-- `extensions`, and there the migration would fail with "type vector does not
-- exist". Pinning the session path makes this migration independent of that.
--
-- Plain SET, not SET LOCAL: the CLI applies migration files outside an explicit
-- transaction block, where SET LOCAL raises "SET LOCAL can only be used in
-- transaction blocks" (25P01) and silently does nothing. The pin is released at
-- the end of this file so it cannot leak into a later migration on the same
-- connection.
set search_path = pg_catalog, public, extensions;

alter table public.organization_sources
  add column approved_at timestamptz,
  add column approved_by uuid;

alter table public.organization_sources
  add constraint organization_sources_approved_by_fkey
    foreign key (approved_by)
    references public.staff_profiles (user_id)
    on delete restrict;

alter table public.organization_sources
  add constraint organization_sources_approval_fields_match_check
    check (
      (approved_at is null and approved_by is null)
      or (approved_at is not null and approved_by is not null)
    );

alter table public.organization_sources
  add constraint organization_sources_approved_at_not_before_created_check
    check (approved_at is null or approved_at >= created_at);

create index organization_sources_approved_by_idx
  on public.organization_sources (approved_by);

create index organization_sources_organization_id_approved_at_idx
  on public.organization_sources (organization_id, approved_at desc)
  where approved_at is not null;

alter table public.document_chunks
  add column embedding_model text;

-- NOT VALID: any vector written before model tagging existed has an unknown
-- vector space and cannot satisfy this rule. Enforcing it on new and updated
-- rows while grandfathering legacy rows is correct here and, unlike a blanket
-- backfill, destroys no data. Run VALIDATE CONSTRAINT once such rows are
-- cleaned up.
alter table public.document_chunks
  add constraint document_chunks_embedding_model_match_check
    check (
      (embedding is null and embedding_model is null)
      or (
        embedding is not null
        and embedding_model is not null
        and btrim(embedding_model) <> ''
      )
    )
    not valid;

create index document_chunks_visit_embedding_model_idx
  on public.document_chunks (organization_id, visit_id, embedding_model)
  where embedding is not null;

-- The original uniqueness rule was (visit_source_id, chunk_index), which allows
-- only one set of chunks per source and therefore only one embedding model at a
-- time. Widening it to include the model lets the same source be embedded by two
-- models simultaneously so their retrieval quality can be compared on identical
-- text. NULLS NOT DISTINCT keeps the old guarantee for not-yet-embedded chunks,
-- which would otherwise all be mutually unique and duplicate freely.
alter table public.document_chunks
  drop constraint document_chunks_visit_source_id_chunk_index_key;

alter table public.document_chunks
  add constraint document_chunks_visit_source_id_model_chunk_index_key
    unique nulls not distinct (visit_source_id, embedding_model, chunk_index);

alter table public.organization_chunks
  add column embedding_model text;

-- NOT VALID: any vector written before model tagging existed has an unknown
-- vector space and cannot satisfy this rule. Enforcing it on new and updated
-- rows while grandfathering legacy rows is correct here and, unlike a blanket
-- backfill, destroys no data. Run VALIDATE CONSTRAINT once such rows are
-- cleaned up.
alter table public.organization_chunks
  add constraint organization_chunks_embedding_model_match_check
    check (
      (embedding is null and embedding_model is null)
      or (
        embedding is not null
        and embedding_model is not null
        and btrim(embedding_model) <> ''
      )
    )
    not valid;

create index organization_chunks_organization_embedding_model_idx
  on public.organization_chunks (organization_id, embedding_model)
  where embedding is not null;

alter table public.organization_chunks
  drop constraint organization_chunks_organization_source_id_chunk_index_key;

alter table public.organization_chunks
  add constraint organization_chunks_source_id_model_chunk_index_key
    unique nulls not distinct (organization_source_id, embedding_model, chunk_index);

-- Re-ingesting a source must replace that model's chunks, which needs DELETE.
-- The chunk tables previously had select/insert/update only, so ingestion could
-- never have cleared stale vectors. Chunks are derived data regenerable from
-- their source, and members already hold UPDATE on these tables, so an
-- organization-scoped DELETE grants no new reach over patient data.
grant delete
on table
  public.organization_chunks,
  public.document_chunks
to authenticated;

create policy document_chunks_delete_for_members
on public.document_chunks
for delete
to authenticated
using (
  (select private.is_organization_member(document_chunks.organization_id))
);

create policy organization_chunks_delete_for_members
on public.organization_chunks
for delete
to authenticated
using (
  (select private.is_organization_member(organization_chunks.organization_id))
);

-- Approval is the switch that publishes a document to patients, so it needs
-- authorization the plain membership update policy does not provide. Without
-- this, any member could approve any document and attribute the approval to a
-- colleague. The insert/update policies elsewhere pin uploaded_by and sent_by to
-- auth.uid() for the same reason; approval was missing that half of the pattern.
create or replace function private.approval_is_self_attested(
  target_approved_by uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    target_approved_by is null
    or target_approved_by = (select auth.uid());
$$;

revoke all privileges
  on function private.approval_is_self_attested(uuid)
  from PUBLIC, anon, authenticated;

grant execute
  on function private.approval_is_self_attested(uuid)
  to authenticated;

drop policy organization_sources_update_for_members
  on public.organization_sources;

create policy organization_sources_update_for_members
on public.organization_sources
for update
to authenticated
using (
  (
    select private.is_organization_member(
      organization_sources.organization_id
    )
  )
)
with check (
  (
    select private.is_organization_member(
      organization_sources.organization_id
    )
  )
  and (
    select private.approval_is_self_attested(organization_sources.approved_by)
  )
);

-- search_path is pinned rather than emptied because the pgvector operator
-- (<=>) and vector_dims() must resolve, and `vector` may live in either public
-- or extensions depending on how the extension was installed. Pinning is
-- deterministic and safe here: these functions are SECURITY INVOKER, so they
-- grant the caller no privilege they do not already hold.
create function public.match_document_chunks(
  p_organization_id uuid,
  p_patient_id uuid,
  p_visit_id uuid,
  p_query_embedding vector,
  p_embedding_model text,
  p_match_count integer default 8,
  p_min_similarity double precision default 0
)
returns table (
  chunk_id uuid,
  visit_source_id uuid,
  source_type text,
  content text,
  chunk_index integer,
  similarity double precision
)
language sql
stable
set search_path = pg_catalog, public, extensions
as $$
  -- The CTE is materialized so the organization/visit/model filters are applied
  -- before any distance is computed. Without the barrier the planner may score a
  -- row belonging to another model first, and comparing vectors of different
  -- dimensions raises an error that would fail the whole request.
  with scoped_chunks as materialized (
    select
      chunk.id,
      chunk.visit_source_id,
      chunk.content,
      chunk.chunk_index,
      chunk.embedding
    from public.document_chunks as chunk
    where chunk.organization_id = p_organization_id
      and chunk.patient_id = p_patient_id
      and chunk.visit_id = p_visit_id
      and chunk.embedding is not null
      and chunk.embedding_model = btrim(p_embedding_model)
      and vector_dims(chunk.embedding) = vector_dims(p_query_embedding)
  )
  select
    scoped.id,
    scoped.visit_source_id,
    source.source_type,
    scoped.content,
    scoped.chunk_index,
    1 - (scoped.embedding <=> p_query_embedding)
  from scoped_chunks as scoped
  inner join public.visit_sources as source
    on source.id = scoped.visit_source_id
  where 1 - (scoped.embedding <=> p_query_embedding)
    >= least(greatest(coalesce(p_min_similarity, 0), -1), 1)
  order by scoped.embedding <=> p_query_embedding
  limit least(greatest(coalesce(p_match_count, 8), 1), 50);
$$;

create function public.match_organization_chunks(
  p_organization_id uuid,
  p_query_embedding vector,
  p_embedding_model text,
  p_match_count integer default 4,
  p_min_similarity double precision default 0
)
returns table (
  chunk_id uuid,
  organization_source_id uuid,
  source_type text,
  title text,
  content text,
  chunk_index integer,
  similarity double precision
)
language sql
stable
set search_path = pg_catalog, public, extensions
as $$
  -- Only approved organization knowledge is retrievable. Unapproved uploads stay
  -- invisible to patient-facing answers even though staff can read the source row.
  with scoped_chunks as materialized (
    select
      chunk.id,
      chunk.organization_source_id,
      chunk.content,
      chunk.chunk_index,
      chunk.embedding
    from public.organization_chunks as chunk
    inner join public.organization_sources as source
      on source.id = chunk.organization_source_id
    where chunk.organization_id = p_organization_id
      and source.organization_id = p_organization_id
      and source.approved_at is not null
      and chunk.embedding is not null
      and chunk.embedding_model = btrim(p_embedding_model)
      and vector_dims(chunk.embedding) = vector_dims(p_query_embedding)
  )
  select
    scoped.id,
    scoped.organization_source_id,
    source.source_type,
    source.title,
    scoped.content,
    scoped.chunk_index,
    1 - (scoped.embedding <=> p_query_embedding)
  from scoped_chunks as scoped
  inner join public.organization_sources as source
    on source.id = scoped.organization_source_id
  where 1 - (scoped.embedding <=> p_query_embedding)
    >= least(greatest(coalesce(p_min_similarity, 0), -1), 1)
  order by scoped.embedding <=> p_query_embedding
  limit least(greatest(coalesce(p_match_count, 4), 1), 50);
$$;

revoke all
  on function public.match_document_chunks(
    uuid,
    uuid,
    uuid,
    vector,
    text,
    integer,
    double precision
  )
  from public, anon, authenticated;

revoke all
  on function public.match_organization_chunks(
    uuid,
    vector,
    text,
    integer,
    double precision
  )
  from public, anon, authenticated;

grant execute
  on function public.match_document_chunks(
    uuid,
    uuid,
    uuid,
    vector,
    text,
    integer,
    double precision
  )
  to authenticated;

grant execute
  on function public.match_organization_chunks(
    uuid,
    vector,
    text,
    integer,
    double precision
  )
  to authenticated;

-- Release the session pin set at the top of this file so it cannot affect any
-- migration applied afterwards on the same connection.
reset search_path;

create extension if not exists vector;

create table public.organization_sources (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  uploaded_by uuid not null,
  source_type text not null,
  title text not null,
  source_text text not null,
  created_at timestamptz not null default now(),

  constraint organization_sources_pkey primary key (id),
  constraint organization_sources_organization_id_id_key
    unique (organization_id, id),
  constraint organization_sources_organization_id_fkey
    foreign key (organization_id)
    references public.organizations (id)
    on delete restrict,
  constraint organization_sources_uploaded_by_fkey
    foreign key (uploaded_by)
    references public.staff_profiles (user_id)
    on delete restrict,
  constraint organization_sources_source_type_not_blank_check
    check (btrim(source_type) <> ''),
  constraint organization_sources_title_not_blank_check
    check (btrim(title) <> ''),
  constraint organization_sources_source_text_not_blank_check
    check (btrim(source_text) <> '')
);

create index organization_sources_organization_id_created_at_idx
  on public.organization_sources (organization_id, created_at desc);

create index organization_sources_uploaded_by_idx
  on public.organization_sources (uploaded_by);

create table public.organization_chunks (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  organization_source_id uuid not null,
  content text not null,
  embedding vector,
  chunk_index integer not null,
  created_at timestamptz not null default now(),

  constraint organization_chunks_pkey primary key (id),
  constraint organization_chunks_source_fkey
    foreign key (organization_id, organization_source_id)
    references public.organization_sources (organization_id, id)
    on delete cascade,
  constraint organization_chunks_content_not_blank_check
    check (btrim(content) <> ''),
  constraint organization_chunks_chunk_index_not_negative_check
    check (chunk_index >= 0),
  constraint organization_chunks_organization_source_id_chunk_index_key
    unique (organization_source_id, chunk_index)
);

create index organization_chunks_organization_id_organization_source_id_idx
  on public.organization_chunks (organization_id, organization_source_id);

alter table public.visit_sources
  add constraint visit_sources_organization_id_patient_id_visit_id_id_key
  unique (organization_id, patient_id, visit_id, id);

create table public.document_chunks (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  patient_id uuid not null,
  visit_id uuid not null,
  visit_source_id uuid not null,
  content text not null,
  embedding vector,
  chunk_index integer not null,
  created_at timestamptz not null default now(),

  constraint document_chunks_pkey primary key (id),
  constraint document_chunks_visit_source_fkey
    foreign key (
      organization_id,
      patient_id,
      visit_id,
      visit_source_id
    )
    references public.visit_sources (
      organization_id,
      patient_id,
      visit_id,
      id
    )
    on delete cascade,
  constraint document_chunks_content_not_blank_check
    check (btrim(content) <> ''),
  constraint document_chunks_chunk_index_not_negative_check
    check (chunk_index >= 0),
  constraint document_chunks_visit_source_id_chunk_index_key
    unique (visit_source_id, chunk_index)
);

create index document_chunks_organization_id_patient_id_visit_id_idx
  on public.document_chunks (organization_id, patient_id, visit_id);

create index document_chunks_organization_id_visit_id_idx
  on public.document_chunks (organization_id, visit_id);

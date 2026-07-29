create table public.conversations (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  patient_id uuid not null,
  visit_id uuid not null,
  created_at timestamptz not null default now(),

  constraint conversations_pkey primary key (id),
  constraint conversations_visit_id_key unique (visit_id),
  constraint conversations_visit_fkey
    foreign key (organization_id, patient_id, visit_id)
    references public.visits (organization_id, patient_id, id)
    on delete cascade
);

create index conversations_organization_id_patient_id_visit_id_idx
  on public.conversations (organization_id, patient_id, visit_id);

create index conversations_visit_id_created_at_idx
  on public.conversations (visit_id, created_at desc);

create table public.messages (
  id uuid not null default gen_random_uuid(),
  conversation_id uuid not null,
  sender text not null,
  content text not null,
  created_at timestamptz not null default now(),

  constraint messages_pkey primary key (id),
  constraint messages_conversation_id_fkey
    foreign key (conversation_id)
    references public.conversations (id)
    on delete cascade,
  constraint messages_sender_check
    check (sender in ('patient', 'assistant', 'staff', 'system')),
  constraint messages_content_not_blank_check
    check (btrim(content) <> '')
);

create index messages_conversation_id_created_at_idx
  on public.messages (conversation_id, created_at);

create table public.message_sources (
  message_id uuid not null,
  -- Intentional polymorphic reference to document_chunks or organization_chunks.
  -- source_scope selects the chunk table, and backend logic validates the target.
  chunk_id uuid not null,
  source_scope text not null,
  relevance_score double precision,

  constraint message_sources_pkey
    primary key (message_id, chunk_id),
  constraint message_sources_message_id_fkey
    foreign key (message_id)
    references public.messages (id)
    on delete cascade,
  constraint message_sources_source_scope_check
    check (source_scope in ('visit', 'organization')),
  constraint message_sources_relevance_score_check
    check (
      relevance_score is null
      or relevance_score between 0 and 1
    )
);

create index message_sources_chunk_id_idx
  on public.message_sources (chunk_id);

create index message_sources_message_id_source_scope_idx
  on public.message_sources (message_id, source_scope);

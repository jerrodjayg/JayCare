create table public.visits (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  patient_id uuid not null,
  created_by uuid not null,
  external_visit_id text,
  visit_date date not null,
  summary_title text,
  created_at timestamptz not null default now(),

  constraint visits_pkey primary key (id),
  constraint visits_organization_id_id_key
    unique (organization_id, id),
  constraint visits_organization_id_patient_id_id_key
    unique (organization_id, patient_id, id),
  constraint visits_patient_fkey
    foreign key (organization_id, patient_id)
    references public.patients (organization_id, id)
    on delete restrict,
  constraint visits_created_by_fkey
    foreign key (created_by)
    references public.staff_profiles (user_id)
    on delete restrict,
  constraint visits_external_visit_id_not_blank_check
    check (
      external_visit_id is null
      or btrim(external_visit_id) <> ''
    ),
  constraint visits_summary_title_not_blank_check
    check (
      summary_title is null
      or btrim(summary_title) <> ''
    ),
  constraint visits_visit_date_not_future_check
    check (visit_date <= current_date)
);

create unique index visits_organization_id_external_visit_id_key
  on public.visits (organization_id, external_visit_id)
  where external_visit_id is not null;

create index visits_organization_id_patient_id_visit_date_idx
  on public.visits (organization_id, patient_id, visit_date desc);

create index visits_created_by_idx
  on public.visits (created_by);

create table public.visit_sources (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  patient_id uuid not null,
  visit_id uuid not null,
  source_type text not null,
  source_text text not null,
  created_at timestamptz not null default now(),

  constraint visit_sources_pkey primary key (id),
  constraint visit_sources_visit_fkey
    foreign key (organization_id, patient_id, visit_id)
    references public.visits (organization_id, patient_id, id)
    on delete cascade,
  constraint visit_sources_source_type_not_blank_check
    check (btrim(source_type) <> ''),
  constraint visit_sources_source_text_not_blank_check
    check (btrim(source_text) <> '')
);

create index visit_sources_visit_id_created_at_idx
  on public.visit_sources (visit_id, created_at);

create index visit_sources_organization_id_patient_id_visit_id_idx
  on public.visit_sources (organization_id, patient_id, visit_id);

create table public.summaries (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  patient_id uuid not null,
  visit_id uuid not null,
  content text not null,
  generated_at timestamptz not null default now(),
  sent_by uuid,
  sent_at timestamptz,

  constraint summaries_pkey primary key (id),
  constraint summaries_visit_fkey
    foreign key (organization_id, patient_id, visit_id)
    references public.visits (organization_id, patient_id, id)
    on delete cascade,
  constraint summaries_sent_by_fkey
    foreign key (sent_by)
    references public.staff_profiles (user_id)
    on delete restrict,
  constraint summaries_content_not_blank_check
    check (btrim(content) <> ''),
  constraint summaries_visit_id_key
    unique (visit_id),
  constraint summaries_sent_fields_match_check
    check (
      (sent_by is null and sent_at is null)
      or (sent_by is not null and sent_at is not null)
    ),
  constraint summaries_sent_at_not_before_generated_check
    check (sent_at is null or sent_at >= generated_at)
);

create index summaries_organization_id_patient_id_generated_at_idx
  on public.summaries (organization_id, patient_id, generated_at desc);

create index summaries_sent_by_idx
  on public.summaries (sent_by);

create index summaries_organization_id_patient_id_visit_id_idx
  on public.summaries (organization_id, patient_id, visit_id);

create table public.patient_access (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  patient_id uuid not null,
  visit_id uuid not null,
  token_hash text not null,
  created_at timestamptz not null default now(),

  constraint patient_access_pkey primary key (id),
  constraint patient_access_visit_fkey
    foreign key (organization_id, patient_id, visit_id)
    references public.visits (organization_id, patient_id, id)
    on delete cascade,
  constraint patient_access_token_hash_not_blank_check
    check (btrim(token_hash) <> ''),
  constraint patient_access_token_hash_key
    unique (token_hash)
);

create index patient_access_organization_id_patient_id_idx
  on public.patient_access (organization_id, patient_id);

create index patient_access_visit_id_idx
  on public.patient_access (visit_id);

create index patient_access_organization_id_patient_id_visit_id_idx
  on public.patient_access (organization_id, patient_id, visit_id);

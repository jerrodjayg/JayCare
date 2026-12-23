-- Legacy writers keep their existing shape. Imported demographics have one
-- encrypted representation, with no implied contact preference or consent.
alter table public.patients
  add column is_imported boolean not null default false,
  add column encrypted_demographics text,
  add column encryption_key_version integer,
  alter column first_name drop not null,
  alter column last_name drop not null,
  alter column date_of_birth drop not null,
  alter column communication_preference drop not null,
  drop constraint patients_communication_contact_check,
  add constraint patients_communication_contact_check check (
    is_imported or
    (communication_preference = 'sms' and phone_number is not null) or
    (communication_preference = 'email' and email is not null) or
    (communication_preference = 'both' and phone_number is not null and email is not null)
  ),
  add constraint patients_representation_check check (
    case when is_imported then
      encrypted_demographics is not null and btrim(encrypted_demographics) <> ''
      and encryption_key_version is not null and encryption_key_version > 0
      and external_patient_id is null and first_name is null and last_name is null
      and date_of_birth is null and phone_number is null and email is null
      and preferred_language is null and communication_preference is null
    else
      encrypted_demographics is null and encryption_key_version is null
      and first_name is not null and last_name is not null
      and date_of_birth is not null and communication_preference is not null
    end
  ),
  add constraint patients_identity_scope unique (organization_id, id, is_imported);

-- Retain the relationship name used by PostgREST. A legacy visit can never
-- reference an imported patient, even if its UUID is known to the writer.
alter table public.visits
  add column is_imported boolean not null default false,
  alter column visit_date drop not null,
  add constraint visits_representation_check check (
    case when is_imported then external_visit_id is null and summary_title is null
    else visit_date is not null end
  ),
  drop constraint visits_patient_fkey,
  add constraint visits_patient_fkey foreign key (organization_id, patient_id, is_imported)
    references public.patients (organization_id, id, is_imported) on delete restrict;

-- Restrictive policies intersect every existing membership policy, including
-- INSERT and both sides of UPDATE. Imported rows await an authorized reader.
create policy patients_legacy_only on public.patients as restrictive for all to authenticated
  using (not is_imported) with check (not is_imported);
create policy visits_legacy_only on public.visits as restrictive for all to authenticated
  using (not is_imported) with check (not is_imported);

-- The existing clinical child policies otherwise allow organization-wide
-- access independently of visit visibility. Messages already check conversations.
create policy visible_visit_required on public.visit_sources as restrictive for all to authenticated
  using (exists (select 1 from public.visits v where v.id = visit_sources.visit_id));
create policy visible_visit_required on public.summaries as restrictive for all to authenticated
  using (exists (select 1 from public.visits v where v.id = summaries.visit_id));
create policy visible_visit_required on public.document_chunks as restrictive for all to authenticated
  using (exists (select 1 from public.visits v where v.id = document_chunks.visit_id));
create policy visible_visit_required on public.conversations as restrictive for all to authenticated
  using (exists (select 1 from public.visits v where v.id = conversations.visit_id));

-- The verified connection is the external namespace. Store only the keyed
-- lookup digest. The encrypted evidence already retains the external IDs.
-- Pin the configured source through a foreign key to serialize concurrent
-- retargeting with the first mapping. Credentials and lifecycle may change.
alter table public.ehr_connections add constraint ehr_connections_source_scope
  unique (organization_id, id, fhir_base_url);
create table private.patient_ehr_identities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  connection_id uuid not null,
  source_fhir_base_url text not null,
  patient_id uuid not null,
  is_imported boolean not null default true check (is_imported),
  lookup_key_version integer not null check (lookup_key_version > 0),
  external_id_hmac bytea not null check (octet_length(external_id_hmac) = 32),
  created_at timestamptz not null default now(),
  unique (organization_id, connection_id, lookup_key_version, external_id_hmac),
  unique (organization_id, connection_id, patient_id, id),
  foreign key (organization_id, connection_id, source_fhir_base_url)
    references public.ehr_connections (organization_id, id, fhir_base_url),
  foreign key (organization_id, patient_id, is_imported) references public.patients (organization_id, id, is_imported)
);
create index patient_ehr_identities_patient_idx on private.patient_ehr_identities (organization_id, patient_id);

create table private.visit_ehr_identities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  connection_id uuid not null,
  patient_identity_id uuid not null,
  patient_id uuid not null,
  visit_id uuid not null,
  lookup_key_version integer not null check (lookup_key_version > 0),
  external_id_hmac bytea not null check (octet_length(external_id_hmac) = 32),
  created_at timestamptz not null default now(),
  unique (organization_id, connection_id, lookup_key_version, external_id_hmac),
  unique (organization_id, connection_id, patient_id, visit_id, id),
  foreign key (organization_id, connection_id, patient_id, patient_identity_id)
    references private.patient_ehr_identities (organization_id, connection_id, patient_id, id),
  foreign key (organization_id, patient_id, visit_id)
    references public.visits (organization_id, patient_id, id)
);
create index visit_ehr_identities_visit_idx on private.visit_ehr_identities (organization_id, patient_id, visit_id);
create index visit_ehr_identities_patient_identity_idx on private.visit_ehr_identities (patient_identity_id);

alter table private.patient_ehr_identities enable row level security;
alter table private.visit_ehr_identities enable row level security;
revoke all on private.patient_ehr_identities, private.visit_ehr_identities
  from public, anon, authenticated, service_role;

-- All prior artifacts and Burst 2 inserts remain unlinked. A link requires
-- the exact source encounter for the same organization, patient and visit.
alter table public.visit_artifacts
  add column patient_id uuid,
  add column visit_id uuid,
  add column visit_identity_id uuid,
  add constraint artifact_identity_complete check (num_nonnulls(patient_id, visit_id, visit_identity_id) in (0,3)),
  add constraint artifact_canonical_visit_fk foreign key (organization_id, patient_id, visit_id)
    references public.visits (organization_id, patient_id, id),
  add constraint artifact_source_visit_fk foreign key (organization_id, connection_id, patient_id, visit_id, visit_identity_id)
    references private.visit_ehr_identities (organization_id, connection_id, patient_id, visit_id, id);
create index visit_artifacts_canonical_visit_idx on public.visit_artifacts (organization_id, patient_id, visit_id)
  where visit_id is not null;
create index visit_artifacts_source_identity_idx on public.visit_artifacts (visit_identity_id)
  where visit_identity_id is not null;

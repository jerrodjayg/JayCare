-- Cut over atomically. Keep historical unlinked artifacts and their revisions intact.
revoke all on function public.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)
  from public, anon, authenticated, service_role;

create table private.import_key_policy (
  organization_id uuid not null,
  connection_id uuid primary key,
  fingerprints jsonb not null check (jsonb_typeof(fingerprints) = 'object'),
  foreign key (organization_id, connection_id) references public.ehr_connections (organization_id, id)
);

alter table public.visit_artifacts add constraint artifact_occurrence_scope
  unique (organization_id, connection_id, owner_id, visit_id, visit_identity_id, id);

create table private.import_occurrences (
  organization_id uuid not null,
  connection_id uuid not null,
  owner_id uuid not null,
  occurrence_id uuid not null,
  visit_id uuid not null,
  visit_identity_id uuid not null,
  artifact_id uuid not null,
  sequence_number bigint not null check (sequence_number > 0),
  content_key_version integer not null check (content_key_version > 0),
  schema_version integer not null check (schema_version > 0),
  content_hmac bytea not null check (octet_length(content_hmac) = 32),
  created_at timestamptz not null default now(),
  primary key (organization_id, connection_id, owner_id, occurrence_id),
  unique (organization_id, connection_id, owner_id, visit_id, sequence_number),
  foreign key (organization_id, connection_id, owner_id, visit_id, visit_identity_id, artifact_id)
    references public.visit_artifacts (organization_id, connection_id, owner_id, visit_id, visit_identity_id, id)
);
create index import_occurrences_artifact_idx on private.import_occurrences (artifact_id);
alter table private.import_key_policy enable row level security;
alter table private.import_occurrences enable row level security;
revoke all on private.import_key_policy, private.import_occurrences from public, anon, authenticated, service_role;

-- Rotation is an administrator operation. Serialize against the writer's SHARE
-- lock and never allow an unmigrated digest to fall outside the read set.
create function private.guard_import_keys() returns trigger language plpgsql set search_path = '' as $$
declare
  keys jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else new.fingerprints end;
  source_id uuid := case when tg_op = 'DELETE' then old.connection_id else new.connection_id end;
begin
  if tg_op <> 'DELETE' and ((select count(*) from jsonb_each(keys)) not between 1 and 2
      or exists (select from jsonb_each(keys) k where k.key !~ '^[1-9][0-9]{0,8}$'
        or jsonb_typeof(k.value) <> 'string' or (keys->>k.key) !~ '^[a-f0-9]{64}$')) then
    raise exception 'Invalid import key policy';
  end if;
  if tg_op = 'UPDATE' and (old.connection_id <> new.connection_id or old.organization_id <> new.organization_id
      or not exists (select from jsonb_each(old.fingerprints) k where keys->k.key = k.value)
      or exists (select from jsonb_each(old.fingerprints) k where keys->k.key <> k.value)) then
    raise exception 'Overlapping import keys required';
  end if;
  if exists (select from private.patient_ehr_identities where connection_id = source_id and not (keys ? lookup_key_version::text))
    or exists (select from private.visit_ehr_identities where connection_id = source_id and not (keys ? lookup_key_version::text))
    or exists (select from private.import_occurrences where connection_id = source_id and not (keys ? content_key_version::text)) then
    raise exception 'Import digest migration required';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function private.guard_import_keys() from public, anon, authenticated, service_role;
create trigger guard_import_keys before insert or update or delete on private.import_key_policy
  for each row execute function private.guard_import_keys();

create function private.import_epic_artifact_v2(actor uuid, body jsonb, snapshot text)
returns uuid language plpgsql set search_path = '' as $$
declare
  org uuid := (body->>'organization')::uuid;
  source_id uuid := (body->>'connection')::uuid;
  occurrence uuid := (body->>'occurrenceId')::uuid;
  registration uuid;
  source_url text;
  policy jsonb;
  versions jsonb := body->'versions';
  newest integer;
  active jsonb;
  lock_id bigint;
  patient_map private.patient_ehr_identities;
  visit_map private.visit_ehr_identities;
  prior private.import_occurrences;
  replay boolean;
  winner uuid;
  expires bigint := (body->>'expires')::bigint;
begin
  if (expires > floor(extract(epoch from clock_timestamp())) and
      expires <= floor(extract(epoch from clock_timestamp())) + 60 and
      body->>'issuer' = 'https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4' and
      octet_length(body->>'clientId') between 1 and 1024 and body->'schema' = '1'::jsonb and
      occurrence is not null and jsonb_typeof(versions) = 'object' and
      (body->>'encrypted') ~ '^[A-Za-z0-9_-]+$' and (body->>'encryptionVersion')::integer > 0 and
      body->>'snapshotHash' = encode(extensions.digest(convert_to(snapshot,'UTF8'),'sha256'),'hex')) is not true then
    raise exception 'Import unavailable';
  end if;

  -- Same lock order as Burst 2, including on retries.
  select c.app_registration_id, c.fhir_base_url into strict registration, source_url
    from public.ehr_connections c where c.id = source_id and c.organization_id = org and c.status = 'active'
      and c.approved_at is not null and c.approved_by is not null and rtrim(c.fhir_base_url,'/') = body->>'issuer'
    for share;
  perform 1 from public.ehr_app_registrations r where r.id = registration
    and lower(r.vendor) = 'epic' and r.environment = 'sandbox' and r.disabled_at is null
    and r.client_id = body->>'clientId' for share;
  if not found then raise exception 'Import unavailable'; end if;
  perform 1 from public.organization_members m where m.organization_id = org and m.user_id = actor
    and m.membership_role in ('admin','member') for share;
  if not found then raise exception 'Import unavailable'; end if;

  select fingerprints into strict policy from private.import_key_policy
    where connection_id = source_id and organization_id = org for share;
  if policy is distinct from (select jsonb_object_agg(key,value->'fingerprint') from jsonb_each(versions))
    or exists (select from jsonb_each(versions) v cross join (values ('patient'),('encounter'),('content')) d(kind)
      where ((v.value->>kind) ~ '^[a-f0-9]{64}$') is not true) then
    raise exception 'Import unavailable';
  end if;
  select max(key::integer) into newest from jsonb_each(policy);
  active := versions->newest::text;

  -- Include every active alias. Sorting the actual lock numbers avoids lock
  -- inversion even on a hash collision. Unique constraints remain authoritative.
  for lock_id in select distinct hashtextextended(value->>kind, 0)
    from jsonb_each(versions) cross join (values ('patient'),('encounter')) d(kind) order by 1
  loop
    perform pg_advisory_xact_lock(lock_id);
  end loop;
  if expires <= extract(epoch from clock_timestamp()) then raise exception 'Import unavailable'; end if;

  -- STRICT rejects ambiguous mappings, even when they point to the same UUID.
  begin
    select p.* into strict patient_map from private.patient_ehr_identities p join jsonb_each(versions) v
      on p.lookup_key_version = v.key::integer and p.external_id_hmac = decode(v.value->>'patient','hex')
      where p.organization_id = org and p.connection_id = source_id for update of p;
    if patient_map.lookup_key_version <> newest then
      update private.patient_ehr_identities set lookup_key_version = newest,
        external_id_hmac = decode(active->>'patient','hex') where id = patient_map.id;
    end if;
  exception when no_data_found then
    insert into public.patients (organization_id,id,is_imported,encrypted_demographics,encryption_key_version)
      values (org,(body->>'patientId')::uuid,true,body->>'encrypted',(body->>'encryptionVersion')::integer);
    insert into private.patient_ehr_identities
      (organization_id,connection_id,source_fhir_base_url,patient_id,lookup_key_version,external_id_hmac)
      values (org,source_id,source_url,(body->>'patientId')::uuid,newest,decode(active->>'patient','hex'))
      returning * into patient_map;
  end;
  begin
    select e.* into strict visit_map from private.visit_ehr_identities e join jsonb_each(versions) v
      on e.lookup_key_version = v.key::integer and e.external_id_hmac = decode(v.value->>'encounter','hex')
      where e.organization_id = org and e.connection_id = source_id for update of e;
    if visit_map.patient_identity_id <> patient_map.id then raise exception 'Import unavailable'; end if;
    if visit_map.lookup_key_version <> newest then
      update private.visit_ehr_identities set lookup_key_version = newest,
        external_id_hmac = decode(active->>'encounter','hex') where id = visit_map.id;
    end if;
  exception when no_data_found then
    insert into public.visits (organization_id,id,patient_id,is_imported,created_by,visit_date)
      values (org,(body->>'visitId')::uuid,patient_map.patient_id,true,actor,
        case when (body->>'date')::date <= current_date then (body->>'date')::date end);
    insert into private.visit_ehr_identities
      (organization_id,connection_id,patient_identity_id,patient_id,visit_id,lookup_key_version,external_id_hmac)
      values (org,source_id,patient_map.id,patient_map.patient_id,(body->>'visitId')::uuid,newest,decode(active->>'encounter','hex'))
      returning * into visit_map;
  end;

  perform pg_advisory_xact_lock(hashtext(actor::text), hashtext(visit_map.visit_id::text));
  select * into prior from private.import_occurrences where organization_id = org and connection_id = source_id
    and owner_id = actor and occurrence_id = occurrence;
  replay := found;
  if not replay then
    select * into prior from private.import_occurrences where organization_id = org and connection_id = source_id
      and owner_id = actor and visit_id = visit_map.visit_id order by sequence_number desc limit 1;
  end if;
  if prior.visit_identity_id = visit_map.id and prior.schema_version = 1
     and prior.content_hmac = decode(versions->prior.content_key_version::text->>'content','hex') then
    winner := prior.artifact_id;
    if prior.content_key_version <> newest then
      update private.import_occurrences set content_key_version = newest, content_hmac = decode(active->>'content','hex')
        where organization_id = org and connection_id = source_id and owner_id = actor and occurrence_id = prior.occurrence_id;
    end if;
  elsif replay then
    raise exception 'Import unavailable';
  else
    winner := (body->>'artifact')::uuid;
    insert into public.visit_artifacts
      (id,organization_id,connection_id,owner_id,import_key,encrypted_snapshot,patient_id,visit_id,visit_identity_id)
      values (winner,org,source_id,actor,'v2:'||occurrence,snapshot,patient_map.patient_id,visit_map.visit_id,visit_map.id);
  end if;
  if not replay then
    insert into private.import_occurrences
      (organization_id,connection_id,owner_id,occurrence_id,visit_id,visit_identity_id,artifact_id,
       sequence_number,content_key_version,schema_version,content_hmac)
      values (org,source_id,actor,occurrence,visit_map.visit_id,visit_map.id,winner,
        coalesce(prior.sequence_number,0)+1,newest,1,decode(active->>'content','hex'));
  end if;
  if expires <= extract(epoch from clock_timestamp()) then raise exception 'Import unavailable'; end if;
  return winner;
end $$;
revoke all on function private.import_epic_artifact_v2(uuid,jsonb,text) from public, anon, authenticated, service_role;

-- Authenticate the exact bounded string before parsing any JSON. Only this
-- entry point has definer privileges. Never expose SQL details to callers.
create function public.import_epic_artifact_v2(p_key_id text,p_payload text,p_snapshot text,p_signature text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  signing_key text;
  expected bytea;
  body jsonb;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
     or num_nonnulls(p_key_id,p_payload,p_snapshot,p_signature) <> 4
     or octet_length(p_key_id) > 48 or octet_length(p_signature) <> 64
     or octet_length(p_payload) not between 1 and 65536 or octet_length(p_snapshot) not between 1 and 16777216
     or p_key_id !~ '^[a-z0-9_-]{1,48}$' or p_signature !~ '^[a-f0-9]{64}$' then
    raise exception 'Import unavailable';
  end if;
  select v.decrypted_secret into strict signing_key from vault.decrypted_secrets v
    where v.name = 'jaycare.epic.import.' || p_key_id;
  if signing_key is null or signing_key !~ '^[0-9A-Fa-f]{64}$' then raise exception 'Import unavailable'; end if;
  expected := extensions.hmac(convert_to('jaycare.epic.import.v2|'||p_key_id||'|'||p_payload,'UTF8'),decode(signing_key,'hex'),'sha256');
  if extensions.digest(expected,'sha256') <> extensions.digest(decode(p_signature,'hex'),'sha256') then
    raise exception 'Import unavailable';
  end if;
  body := p_payload::jsonb;
  if (body->>'actor')::uuid is distinct from actor then raise exception 'Import unavailable'; end if;
  return private.import_epic_artifact_v2(actor,body,p_snapshot);
exception when others then
  raise exception 'Import unavailable';
end $$;
revoke all on function public.import_epic_artifact_v2(text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.import_epic_artifact_v2(text,text,text,text) to authenticated;

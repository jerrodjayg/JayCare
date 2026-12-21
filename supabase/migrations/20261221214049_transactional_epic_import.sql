-- No repair or rewrite of legacy clinical data. Report only a mismatch count.
do $$
declare mismatches bigint;
begin
  select count(*) into mismatches from public.visit_artifacts a
  join public.ehr_connections c on c.id = a.connection_id
  where c.organization_id <> a.organization_id;
  if mismatches > 0 then
    raise exception 'Epic import migration stopped: % inconsistent artifact(s)', mismatches;
  end if;
end $$;

alter table public.ehr_connections add constraint ehr_connections_org_id_unique unique (organization_id, id);
alter table public.visit_artifacts add constraint visit_artifacts_connection_org_fk
  foreign key (organization_id, connection_id) references public.ehr_connections (organization_id, id);

create function public.import_epic_artifact(
  p_key_id text, p_org uuid, p_connection uuid, p_artifact uuid, p_import_key text,
  p_client text, p_issuer text, p_snapshot text, p_expires bigint, p_signature text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  registration uuid;
  signing_key text;
  payload text;
  expected bytea;
  result uuid;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
     or p_org is null or p_connection is null or p_artifact is null
     or p_key_id is null or p_key_id !~ '^[a-z0-9_-]{1,48}$'
     or p_import_key is null or p_import_key !~ '^[0-9a-f]{64}$'
     or p_signature is null or p_signature !~ '^[0-9a-f]{64}$'
     or p_snapshot is null or p_snapshot = '' or p_client is null or p_client = ''
     or p_issuer is distinct from 'https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4'
     or p_expires is null or p_expires <= floor(extract(epoch from clock_timestamp()))
     or p_expires > floor(extract(epoch from clock_timestamp())) + 60 then
    raise exception 'Import unavailable';
  end if;

  select v.decrypted_secret into signing_key from vault.decrypted_secrets v
    where v.name = 'jaycare.epic.import.' || p_key_id;
  if signing_key is null or signing_key !~ '^[0-9A-Fa-f]{64}$' then raise exception 'Import unavailable'; end if;
  payload := concat_ws('|','jaycare.epic.import.v1',p_key_id,actor,p_org,p_connection,p_artifact,p_import_key,
    encode(extensions.digest(convert_to(p_client,'UTF8'),'sha256'),'hex'),
    encode(extensions.digest(convert_to(p_issuer,'UTF8'),'sha256'),'hex'),
    encode(extensions.digest(convert_to(p_snapshot,'UTF8'),'sha256'),'hex'),p_expires);
  expected := extensions.hmac(convert_to(payload,'UTF8'),decode(signing_key,'hex'),'sha256');
  if extensions.digest(expected,'sha256') <> extensions.digest(decode(p_signature,'hex'),'sha256') then
    raise exception 'Import unavailable';
  end if;

  -- Explicit order. SHARE permits concurrent imports, and conflicts with non-key
  -- lifecycle UPDATEs as well as DELETEs. Lock before looking up any replay.
  select c.app_registration_id into registration from public.ehr_connections c
    where c.id = p_connection and c.organization_id = p_org and c.status = 'active'
      and c.approved_at is not null and c.approved_by is not null and rtrim(c.fhir_base_url,'/') = p_issuer
    for share;
  if not found then raise exception 'Import unavailable'; end if;
  perform 1 from public.ehr_app_registrations r where r.id = registration
    and lower(r.vendor) = 'epic' and r.environment = 'sandbox' and r.disabled_at is null
    and r.client_id = p_client for share;
  if not found then raise exception 'Import unavailable'; end if;
  perform 1 from public.organization_members m where m.organization_id = p_org and m.user_id = actor
    and m.membership_role in ('admin','member') for share;
  if not found then raise exception 'Import unavailable'; end if;

  insert into public.visit_artifacts(id, organization_id, connection_id, owner_id, import_key, encrypted_snapshot)
    values (p_artifact,p_org,p_connection,actor,p_import_key,p_snapshot)
    on conflict (owner_id,connection_id,import_key) do nothing returning id into result;
  if result is null then
    select a.id into strict result from public.visit_artifacts a where a.owner_id = actor
      and a.organization_id = p_org and a.connection_id = p_connection and a.import_key = p_import_key;
  end if;
  -- A lock or duplicate wait can outlive the original proof. Roll back the insert too.
  if p_expires <= floor(extract(epoch from clock_timestamp())) then raise exception 'Import unavailable'; end if;
  return result;
end $$;
revoke all on function public.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)
  from public, anon, authenticated, service_role;
grant execute on function public.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)
  to authenticated;
revoke insert on public.visit_artifacts from service_role;

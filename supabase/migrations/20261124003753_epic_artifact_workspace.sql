-- This deployment supports one explicitly provisioned sandbox connection.
create function public.authorized_epic_connection(connection_id uuid, expected_client_id text, expected_issuer text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.organization_id from public.ehr_connections c
  join public.ehr_app_registrations a on a.id = c.app_registration_id
  join public.organization_members m on m.organization_id = c.organization_id
  where auth.uid() is not null and m.user_id = auth.uid() and c.id = connection_id
    and c.status = 'active' and c.approved_by is not null and c.approved_at is not null
    and lower(a.vendor) = 'epic' and a.environment = 'sandbox' and a.disabled_at is null
    and a.client_id = expected_client_id
    and rtrim(c.fhir_base_url, '/') = rtrim(expected_issuer, '/')
$$;
revoke all on function public.authorized_epic_connection(uuid,text,text) from public, anon;
grant execute on function public.authorized_epic_connection(uuid,text,text) to authenticated;

create table public.visit_artifacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  connection_id uuid not null references public.ehr_connections(id),
  owner_id uuid not null references auth.users(id),
  import_key text not null,
  encrypted_snapshot text not null,
  encrypted_summary text,
  revision integer not null default 0,
  approved_at timestamptz,
  approved_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(owner_id, connection_id, import_key),
  check ((approved_at is null) = (approved_by is null)),
  check (approved_at is null or encrypted_summary is not null)
);
create index visit_artifacts_owner_created_idx on public.visit_artifacts(owner_id, created_at desc);
create index visit_artifacts_connection_idx on public.visit_artifacts(connection_id);
create index visit_artifacts_organization_idx on public.visit_artifacts(organization_id);
alter table public.visit_artifacts enable row level security;
revoke all on public.visit_artifacts from public, anon, authenticated;
grant select on public.visit_artifacts to authenticated;
grant select, insert on public.visit_artifacts to service_role;
create function private.can_read_artifact(connection_id uuid, organization_id uuid, owner_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and owner_id = auth.uid() and exists (
    select 1 from public.ehr_connections c
    join public.ehr_app_registrations r on r.id = c.app_registration_id
    join public.organization_members m on m.organization_id = c.organization_id
    where c.id = connection_id and c.organization_id = can_read_artifact.organization_id
      and m.user_id = auth.uid() and c.status = 'active' and c.approved_at is not null
      and c.approved_by is not null and r.disabled_at is null
  )
$$;
revoke all on function private.can_read_artifact(uuid,uuid,uuid) from public, anon;
grant execute on function private.can_read_artifact(uuid,uuid,uuid) to authenticated;
create policy artifact_owner_read on public.visit_artifacts for select to authenticated using (
  private.can_read_artifact(connection_id, organization_id, owner_id)
);
-- ehr_connections SELECT is itself membership-scoped by its existing RLS policy.
create table public.artifact_summary_history (
  artifact_id uuid not null references public.visit_artifacts(id),
  revision integer not null,
  encrypted_summary text not null,
  approved_at timestamptz,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (artifact_id, revision)
);
alter table public.artifact_summary_history enable row level security;
revoke all on public.artifact_summary_history from public, anon, authenticated;
grant select on public.artifact_summary_history to authenticated;
create policy artifact_history_owner_read on public.artifact_summary_history for select to authenticated
  using (exists (select 1 from public.visit_artifacts a where a.id = artifact_id));
create function public.save_artifact_summary(artifact_id uuid, actor_id uuid, expected_revision integer, summary_ciphertext text, approve boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare item public.visit_artifacts; next_revision integer; approval timestamptz;
begin
  select a.* into item from public.visit_artifacts a
  join public.ehr_connections c on c.id = a.connection_id and c.organization_id = a.organization_id
  join public.ehr_app_registrations r on r.id = c.app_registration_id and r.disabled_at is null
  join public.organization_members m on m.organization_id = a.organization_id
  where a.id = artifact_id and a.owner_id = actor_id and m.user_id = actor_id
    and c.status = 'active' and c.approved_at is not null and c.approved_by is not null
  for update of a;
  if item.id is null or actor_id is null then raise exception 'Artifact unavailable'; end if;
  if item.revision is distinct from expected_revision then raise exception 'Revision conflict'; end if;
  if approve is null then raise exception 'Invalid approval'; end if;
  if summary_ciphertext is null or length(summary_ciphertext) not between 1 and 200000 then raise exception 'Invalid summary'; end if;
  next_revision := item.revision + 1;
  approval := case when approve then now() else null end;
  update public.visit_artifacts set encrypted_summary = summary_ciphertext, revision = next_revision,
    approved_at = approval, approved_by = case when approve then actor_id else null end where id = artifact_id;
  insert into public.artifact_summary_history(artifact_id,revision,encrypted_summary,approved_at,actor_id)
    values (artifact_id,next_revision,summary_ciphertext,approval,actor_id);
  return next_revision;
end $$;
revoke all on function public.save_artifact_summary(uuid,uuid,integer,text,boolean) from public, anon, authenticated;
grant execute on function public.save_artifact_summary(uuid,uuid,integer,text,boolean) to service_role;

create schema if not exists private;

revoke all privileges on schema private from PUBLIC, anon, authenticated;

create or replace function private.is_organization_member(
  target_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.organization_members as membership
      inner join public.staff_profiles as profile
        on profile.user_id = membership.user_id
      where membership.organization_id = target_organization_id
        and membership.user_id = (select auth.uid())
    );
$$;

create or replace function private.is_organization_admin(
  target_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.organization_members as membership
      inner join public.staff_profiles as profile
        on profile.user_id = membership.user_id
      where membership.organization_id = target_organization_id
        and membership.user_id = (select auth.uid())
        and membership.membership_role = 'admin'
    );
$$;

create or replace function private.shares_organization_with_user(
  target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.organization_members as caller_membership
      inner join public.staff_profiles as caller_profile
        on caller_profile.user_id = caller_membership.user_id
      inner join public.organization_members as target_membership
        on target_membership.organization_id =
          caller_membership.organization_id
      inner join public.staff_profiles as target_profile
        on target_profile.user_id = target_membership.user_id
      where caller_membership.user_id = (select auth.uid())
        and target_membership.user_id = target_user_id
    );
$$;

revoke all privileges
  on function private.is_organization_member(uuid)
  from PUBLIC, anon, authenticated;

revoke all privileges
  on function private.is_organization_admin(uuid)
  from PUBLIC, anon, authenticated;

revoke all privileges
  on function private.shares_organization_with_user(uuid)
  from PUBLIC, anon, authenticated;

grant usage on schema private to authenticated;

grant execute
  on function private.is_organization_member(uuid)
  to authenticated;

grant execute
  on function private.is_organization_admin(uuid)
  to authenticated;

grant execute
  on function private.shares_organization_with_user(uuid)
  to authenticated;

alter table public.organizations enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invites enable row level security;
alter table public.patients enable row level security;
alter table public.visits enable row level security;
alter table public.visit_sources enable row level security;
alter table public.summaries enable row level security;
alter table public.patient_access enable row level security;
alter table public.organization_sources enable row level security;
alter table public.organization_chunks enable row level security;
alter table public.document_chunks enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.message_sources enable row level security;

revoke all privileges
on table
  public.organizations,
  public.staff_profiles,
  public.organization_members,
  public.organization_invites,
  public.patients,
  public.visits,
  public.visit_sources,
  public.summaries,
  public.patient_access,
  public.organization_sources,
  public.organization_chunks,
  public.document_chunks,
  public.conversations,
  public.messages,
  public.message_sources
from PUBLIC, anon, authenticated;

grant select
on table
  public.organizations,
  public.staff_profiles,
  public.organization_members,
  public.organization_invites,
  public.patients,
  public.visits,
  public.visit_sources,
  public.summaries,
  public.organization_sources,
  public.organization_chunks,
  public.document_chunks,
  public.conversations,
  public.messages,
  public.message_sources
to authenticated;

grant insert
on table
  public.staff_profiles,
  public.organization_invites,
  public.patients,
  public.visits,
  public.visit_sources,
  public.summaries,
  public.organization_sources,
  public.organization_chunks,
  public.document_chunks,
  public.conversations,
  public.messages,
  public.message_sources
to authenticated;

grant update
on table
  public.staff_profiles,
  public.patients,
  public.visits,
  public.visit_sources,
  public.summaries,
  public.organization_sources,
  public.organization_chunks,
  public.document_chunks,
  public.conversations
to authenticated;

create policy organizations_select_for_members
on public.organizations
for select
to authenticated
using (
  (select private.is_organization_member(organizations.id))
);

create policy staff_profiles_select_own
on public.staff_profiles
for select
to authenticated
using (
  staff_profiles.user_id = (select auth.uid())
);

create policy staff_profiles_select_shared_organization
on public.staff_profiles
for select
to authenticated
using (
  (select private.shares_organization_with_user(staff_profiles.user_id))
);

create policy staff_profiles_insert_own
on public.staff_profiles
for insert
to authenticated
with check (
  staff_profiles.user_id = (select auth.uid())
);

create policy staff_profiles_update_own
on public.staff_profiles
for update
to authenticated
using (
  staff_profiles.user_id = (select auth.uid())
)
with check (
  staff_profiles.user_id = (select auth.uid())
);

create policy organization_members_select_for_members
on public.organization_members
for select
to authenticated
using (
  (
    select private.is_organization_member(
      organization_members.organization_id
    )
  )
);

create policy organization_invites_select_for_admins
on public.organization_invites
for select
to authenticated
using (
  (
    select private.is_organization_admin(
      organization_invites.organization_id
    )
  )
);

create policy organization_invites_insert_for_admins
on public.organization_invites
for insert
to authenticated
with check (
  (
    select private.is_organization_admin(
      organization_invites.organization_id
    )
  )
  and organization_invites.invited_by = (select auth.uid())
);

create policy patients_select_for_members
on public.patients
for select
to authenticated
using (
  (select private.is_organization_member(patients.organization_id))
);

create policy patients_insert_for_members
on public.patients
for insert
to authenticated
with check (
  (select private.is_organization_member(patients.organization_id))
);

create policy patients_update_for_members
on public.patients
for update
to authenticated
using (
  (select private.is_organization_member(patients.organization_id))
)
with check (
  (select private.is_organization_member(patients.organization_id))
);

create policy visits_select_for_members
on public.visits
for select
to authenticated
using (
  (select private.is_organization_member(visits.organization_id))
);

create policy visits_insert_for_members
on public.visits
for insert
to authenticated
with check (
  (select private.is_organization_member(visits.organization_id))
  and visits.created_by = (select auth.uid())
);

create policy visits_update_for_members
on public.visits
for update
to authenticated
using (
  (select private.is_organization_member(visits.organization_id))
)
with check (
  (select private.is_organization_member(visits.organization_id))
);

create policy visit_sources_select_for_members
on public.visit_sources
for select
to authenticated
using (
  (
    select private.is_organization_member(
      visit_sources.organization_id
    )
  )
);

create policy visit_sources_insert_for_members
on public.visit_sources
for insert
to authenticated
with check (
  (
    select private.is_organization_member(
      visit_sources.organization_id
    )
  )
);

create policy visit_sources_update_for_members
on public.visit_sources
for update
to authenticated
using (
  (
    select private.is_organization_member(
      visit_sources.organization_id
    )
  )
)
with check (
  (
    select private.is_organization_member(
      visit_sources.organization_id
    )
  )
);

create policy summaries_select_for_members
on public.summaries
for select
to authenticated
using (
  (select private.is_organization_member(summaries.organization_id))
);

create policy summaries_insert_for_members
on public.summaries
for insert
to authenticated
with check (
  (select private.is_organization_member(summaries.organization_id))
);

create policy summaries_update_for_members
on public.summaries
for update
to authenticated
using (
  (select private.is_organization_member(summaries.organization_id))
)
with check (
  (select private.is_organization_member(summaries.organization_id))
  and (
    summaries.sent_by is null
    or summaries.sent_by = (select auth.uid())
  )
);

create policy organization_sources_select_for_members
on public.organization_sources
for select
to authenticated
using (
  (
    select private.is_organization_member(
      organization_sources.organization_id
    )
  )
);

create policy organization_sources_insert_for_members
on public.organization_sources
for insert
to authenticated
with check (
  (
    select private.is_organization_member(
      organization_sources.organization_id
    )
  )
  and organization_sources.uploaded_by = (select auth.uid())
);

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
);

create policy organization_chunks_select_for_members
on public.organization_chunks
for select
to authenticated
using (
  (
    select private.is_organization_member(
      organization_chunks.organization_id
    )
  )
);

create policy organization_chunks_insert_for_members
on public.organization_chunks
for insert
to authenticated
with check (
  (
    select private.is_organization_member(
      organization_chunks.organization_id
    )
  )
);

create policy organization_chunks_update_for_members
on public.organization_chunks
for update
to authenticated
using (
  (
    select private.is_organization_member(
      organization_chunks.organization_id
    )
  )
)
with check (
  (
    select private.is_organization_member(
      organization_chunks.organization_id
    )
  )
);

create policy document_chunks_select_for_members
on public.document_chunks
for select
to authenticated
using (
  (
    select private.is_organization_member(
      document_chunks.organization_id
    )
  )
);

create policy document_chunks_insert_for_members
on public.document_chunks
for insert
to authenticated
with check (
  (
    select private.is_organization_member(
      document_chunks.organization_id
    )
  )
);

create policy document_chunks_update_for_members
on public.document_chunks
for update
to authenticated
using (
  (
    select private.is_organization_member(
      document_chunks.organization_id
    )
  )
)
with check (
  (
    select private.is_organization_member(
      document_chunks.organization_id
    )
  )
);

create policy conversations_select_for_members
on public.conversations
for select
to authenticated
using (
  (
    select private.is_organization_member(
      conversations.organization_id
    )
  )
);

create policy conversations_insert_for_members
on public.conversations
for insert
to authenticated
with check (
  (
    select private.is_organization_member(
      conversations.organization_id
    )
  )
);

create policy conversations_update_for_members
on public.conversations
for update
to authenticated
using (
  (
    select private.is_organization_member(
      conversations.organization_id
    )
  )
)
with check (
  (
    select private.is_organization_member(
      conversations.organization_id
    )
  )
);

create policy messages_select_for_members
on public.messages
for select
to authenticated
using (
  exists (
    select 1
    from public.conversations
    where conversations.id = messages.conversation_id
      and (
        select private.is_organization_member(
          conversations.organization_id
        )
      )
  )
);

create policy messages_insert_for_members
on public.messages
for insert
to authenticated
with check (
  exists (
    select 1
    from public.conversations
    where conversations.id = messages.conversation_id
      and (
        select private.is_organization_member(
          conversations.organization_id
        )
      )
  )
);

create policy message_sources_select_for_members
on public.message_sources
for select
to authenticated
using (
  exists (
    select 1
    from public.messages
    inner join public.conversations
      on conversations.id = messages.conversation_id
    where messages.id = message_sources.message_id
      and (
        select private.is_organization_member(
          conversations.organization_id
        )
      )
  )
);

create policy message_sources_insert_for_members
on public.message_sources
for insert
to authenticated
with check (
  exists (
    select 1
    from public.messages
    inner join public.conversations
      on conversations.id = messages.conversation_id
    where messages.id = message_sources.message_id
      and (
        select private.is_organization_member(
          conversations.organization_id
        )
      )
  )
);

alter table public.organization_invites
  add column expires_at timestamp with time zone
  not null
  default (now() + interval '7 days');

create function public.get_organization_invite(
  p_invite_token_hash text
)
returns table (
  organization_name text,
  recipient_email text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    organization.name as organization_name,
    invite.recipient_email
  from public.organization_invites as invite
  inner join public.organizations as organization
    on organization.id = invite.organization_id
  where
    lower(btrim(coalesce(p_invite_token_hash, ''))) ~ '^[0-9a-f]{64}$'
    and invite.invite_token_hash = lower(btrim(p_invite_token_hash))
    and invite.expires_at > statement_timestamp()
  limit 1;
$$;

revoke all privileges
  on function public.get_organization_invite(text)
  from public, anon, authenticated;

grant execute
  on function public.get_organization_invite(text)
  to anon, authenticated;

create function public.accept_organization_invite(
  p_invite_token_hash text,
  p_first_name text,
  p_last_name text,
  p_phone_number text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  authenticated_user_id uuid := (select auth.uid());
  authenticated_email text;
  invite_id uuid;
  invited_organization_id uuid;
  invited_email text;
  normalized_invite_token_hash text :=
    lower(btrim(coalesce(p_invite_token_hash, '')));
  normalized_first_name text := btrim(coalesce(p_first_name, ''));
  normalized_last_name text := btrim(coalesce(p_last_name, ''));
  normalized_phone_number text := btrim(coalesce(p_phone_number, ''));
begin
  if authenticated_user_id is null then
    raise exception 'Authentication is required'
      using errcode = '42501';
  end if;

  if normalized_invite_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid or expired organization invite'
      using errcode = '22023';
  end if;

  if normalized_first_name = ''
    or normalized_last_name = ''
    or normalized_phone_number = ''
  then
    raise exception 'First name, last name, and phone number are required'
      using errcode = '22023';
  end if;

  if char_length(normalized_first_name) > 100
    or char_length(normalized_last_name) > 100
    or char_length(normalized_phone_number) > 50
  then
    raise exception 'Profile field exceeds maximum length'
      using errcode = '22023';
  end if;

  select
    invite.id,
    invite.organization_id,
    invite.recipient_email
  into
    invite_id,
    invited_organization_id,
    invited_email
  from public.organization_invites as invite
  where invite.invite_token_hash = normalized_invite_token_hash
    and invite.expires_at > statement_timestamp()
  for update;

  if invite_id is null then
    raise exception 'Invalid or expired organization invite'
      using errcode = 'P0002';
  end if;

  select lower(btrim(authenticated_user.email))
  into authenticated_email
  from auth.users as authenticated_user
  where authenticated_user.id = authenticated_user_id;

  if authenticated_email is null
    or authenticated_email <> invited_email
  then
    raise exception 'Authenticated account does not match organization invite'
      using errcode = '42501';
  end if;

  insert into public.staff_profiles (
    user_id,
    first_name,
    last_name,
    phone_number
  )
  values (
    authenticated_user_id,
    normalized_first_name,
    normalized_last_name,
    normalized_phone_number
  )
  on conflict (user_id) do nothing;

  if exists (
    select 1
    from public.organization_members as membership
    where membership.organization_id = invited_organization_id
      and membership.user_id = authenticated_user_id
  ) then
    raise unique_violation
      using message = 'Organization membership already exists';
  end if;

  insert into public.organization_members (
    organization_id,
    user_id,
    membership_role
  )
  values (
    invited_organization_id,
    authenticated_user_id,
    'admin'
  );

  delete from public.organization_invites as invite
  where invite.id = invite_id;

  if not found then
    raise exception 'Invalid or expired organization invite'
      using errcode = 'P0002';
  end if;

  return invited_organization_id;
end;
$$;

revoke all privileges
  on function public.accept_organization_invite(text, text, text, text)
  from public, anon, authenticated;

grant execute
  on function public.accept_organization_invite(text, text, text, text)
  to authenticated;

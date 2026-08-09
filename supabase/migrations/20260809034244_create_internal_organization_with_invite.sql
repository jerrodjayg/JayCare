create table private.internal_organization_creation_requests (
  submission_id uuid not null,
  requested_by uuid not null,
  organization_id uuid not null,
  created_at timestamptz not null default now(),

  constraint internal_organization_creation_requests_pkey
    primary key (submission_id),
  constraint internal_organization_creation_requests_requested_by_fkey
    foreign key (requested_by)
    references auth.users (id)
    on delete cascade,
  constraint internal_organization_creation_requests_organization_id_key
    unique (organization_id),
  constraint internal_organization_creation_requests_organization_id_fkey
    foreign key (organization_id)
    references public.organizations (id)
    on delete cascade
);

alter table private.internal_organization_creation_requests
  enable row level security;

revoke all
  on table private.internal_organization_creation_requests
  from public, anon, authenticated;

create or replace function public.create_organization_with_invite(
  p_name text,
  p_organization_type text,
  p_company_phone text,
  p_recipient_email text,
  p_address_line_1 text,
  p_address_line_2 text,
  p_city text,
  p_state text,
  p_postal_code text,
  p_country text,
  p_invite_token_hash text,
  p_submission_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_organization_id uuid;
  normalized_name text := btrim(coalesce(p_name, ''));
  normalized_organization_type text := btrim(coalesce(p_organization_type, ''));
  normalized_company_phone text := btrim(coalesce(p_company_phone, ''));
  normalized_recipient_email text := lower(btrim(coalesce(p_recipient_email, '')));
  normalized_address_line_1 text := btrim(coalesce(p_address_line_1, ''));
  normalized_address_line_2 text := btrim(coalesce(p_address_line_2, ''));
  normalized_city text := btrim(coalesce(p_city, ''));
  normalized_state text := btrim(coalesce(p_state, ''));
  normalized_postal_code text := btrim(coalesce(p_postal_code, ''));
  normalized_country text := btrim(coalesce(p_country, ''));
  normalized_invite_token_hash text := lower(btrim(coalesce(p_invite_token_hash, '')));
  requesting_user_id uuid := (select auth.uid());
begin
  if not public.is_internal_admin() then
    raise exception 'Internal administrator access is required'
      using errcode = '42501';
  end if;

  if normalized_name = ''
    or normalized_company_phone = ''
    or normalized_recipient_email = ''
    or normalized_address_line_1 = ''
    or normalized_address_line_2 = ''
    or normalized_city = ''
    or normalized_state = ''
    or normalized_postal_code = ''
    or normalized_country = ''
  then
    raise exception 'All organization and recipient fields are required'
      using errcode = '22023';
  end if;

  if normalized_organization_type not in (
    'hospital',
    'clinic',
    'urgent_care',
    'private_practice',
    'other'
  ) then
    raise exception 'Invalid organization type'
      using errcode = '22023';
  end if;

  if normalized_recipient_email
    !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  then
    raise exception 'Invalid recipient email'
      using errcode = '22023';
  end if;

  if normalized_invite_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid invite token hash'
      using errcode = '22023';
  end if;

  if p_submission_id is null then
    raise exception 'Invalid organization creation submission identifier'
      using errcode = '22023';
  end if;

  if char_length(normalized_name) > 200
    or char_length(normalized_company_phone) > 50
    or char_length(normalized_recipient_email) > 320
    or char_length(normalized_address_line_1) > 250
    or char_length(normalized_address_line_2) > 250
    or char_length(normalized_city) > 120
    or char_length(normalized_state) > 120
    or char_length(normalized_postal_code) > 32
    or char_length(normalized_country) > 120
  then
    raise exception 'Organization or recipient field exceeds maximum length'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_submission_id::text, 0)
  );

  if exists (
    select 1
    from private.internal_organization_creation_requests as request
    where request.submission_id = p_submission_id
  ) then
    raise exception 'Organization creation submission has already been processed'
      using errcode = 'P0001';
  end if;

  insert into public.organizations (
    name,
    organization_type,
    company_phone,
    address_line_1,
    address_line_2,
    city,
    state,
    postal_code,
    country
  )
  values (
    normalized_name,
    normalized_organization_type,
    normalized_company_phone,
    normalized_address_line_1,
    normalized_address_line_2,
    normalized_city,
    normalized_state,
    normalized_postal_code,
    normalized_country
  )
  returning id into new_organization_id;

  insert into public.organization_invites (
    organization_id,
    recipient_email,
    invite_token_hash
  )
  values (
    new_organization_id,
    normalized_recipient_email,
    normalized_invite_token_hash
  );

  insert into private.internal_organization_creation_requests (
    submission_id,
    requested_by,
    organization_id
  )
  values (
    p_submission_id,
    requesting_user_id,
    new_organization_id
  );

  return new_organization_id;
end;
$$;

revoke all
  on function public.create_organization_with_invite(
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    uuid
  )
  from public, anon, authenticated;

grant execute
  on function public.create_organization_with_invite(
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    text,
    uuid
  )
  to authenticated;

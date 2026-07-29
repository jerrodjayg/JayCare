create table public.organizations (
  id uuid not null default gen_random_uuid(),
  name text not null,
  organization_type text not null,
  default_communication_channel text not null,
  created_at timestamptz not null default now(),

  constraint organizations_pkey primary key (id),
  constraint organizations_name_not_blank_check
    check (btrim(name) <> ''),
  constraint organizations_type_check
    check (
      organization_type in (
        'hospital',
        'clinic',
        'urgent_care',
        'private_practice',
        'other'
      )
    ),
  constraint organizations_default_communication_channel_check
    check (default_communication_channel in ('sms', 'email', 'both'))
);

create table public.staff_profiles (
  user_id uuid not null,
  first_name text not null,
  last_name text not null,
  job_title text,
  created_at timestamptz not null default now(),

  constraint staff_profiles_pkey primary key (user_id),
  constraint staff_profiles_user_id_fkey
    foreign key (user_id)
    references auth.users (id)
    on delete cascade,
  constraint staff_profiles_first_name_not_blank_check
    check (btrim(first_name) <> ''),
  constraint staff_profiles_last_name_not_blank_check
    check (btrim(last_name) <> ''),
  constraint staff_profiles_job_title_not_blank_check
    check (job_title is null or btrim(job_title) <> '')
);

create table public.organization_members (
  organization_id uuid not null,
  user_id uuid not null,
  membership_role text not null,
  created_at timestamptz not null default now(),

  constraint organization_members_pkey
    primary key (organization_id, user_id),
  constraint organization_members_organization_id_fkey
    foreign key (organization_id)
    references public.organizations (id)
    on delete cascade,
  constraint organization_members_user_id_fkey
    foreign key (user_id)
    references public.staff_profiles (user_id)
    on delete cascade,
  constraint organization_members_membership_role_check
    check (membership_role in ('admin', 'member'))
);

create index organization_members_user_id_organization_id_idx
  on public.organization_members (user_id, organization_id);

create table public.organization_invites (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  invited_email text not null,
  membership_role text not null,
  token_hash text not null,
  invited_by uuid not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),

  constraint organization_invites_pkey primary key (id),
  constraint organization_invites_organization_id_fkey
    foreign key (organization_id)
    references public.organizations (id)
    on delete cascade,
  constraint organization_invites_invited_by_fkey
    foreign key (invited_by)
    references public.staff_profiles (user_id)
    on delete restrict,
  constraint organization_invites_inviter_membership_fkey
    foreign key (organization_id, invited_by)
    references public.organization_members (organization_id, user_id)
    on delete no action
    deferrable initially deferred,
  constraint organization_invites_invited_email_normalized_check
    check (
      btrim(invited_email) <> ''
      and invited_email = lower(btrim(invited_email))
    ),
  constraint organization_invites_membership_role_check
    check (membership_role in ('admin', 'member')),
  constraint organization_invites_token_hash_not_blank_check
    check (btrim(token_hash) <> ''),
  constraint organization_invites_expires_after_created_check
    check (expires_at > created_at),
  constraint organization_invites_accepted_after_created_check
    check (accepted_at is null or accepted_at >= created_at),
  constraint organization_invites_accepted_before_expiry_check
    check (accepted_at is null or accepted_at <= expires_at),
  constraint organization_invites_token_hash_key unique (token_hash)
);

create index organization_invites_organization_id_idx
  on public.organization_invites (organization_id);

create index organization_invites_invited_email_idx
  on public.organization_invites (invited_email);

create index organization_invites_invited_by_idx
  on public.organization_invites (invited_by);

create index organization_invites_organization_id_invited_by_idx
  on public.organization_invites (organization_id, invited_by);

create table public.patients (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  external_patient_id text,
  first_name text not null,
  last_name text not null,
  date_of_birth date not null,
  phone_number text,
  email text,
  preferred_language text,
  communication_preference text not null,
  created_at timestamptz not null default now(),

  constraint patients_pkey primary key (id),
  constraint patients_organization_id_fkey
    foreign key (organization_id)
    references public.organizations (id)
    on delete restrict,
  constraint patients_organization_id_id_key
    unique (organization_id, id),
  constraint patients_external_patient_id_not_blank_check
    check (
      external_patient_id is null
      or btrim(external_patient_id) <> ''
    ),
  constraint patients_first_name_not_blank_check
    check (btrim(first_name) <> ''),
  constraint patients_last_name_not_blank_check
    check (btrim(last_name) <> ''),
  constraint patients_date_of_birth_not_future_check
    check (date_of_birth <= current_date),
  constraint patients_phone_number_not_blank_check
    check (phone_number is null or btrim(phone_number) <> ''),
  constraint patients_email_not_blank_check
    check (email is null or btrim(email) <> ''),
  constraint patients_preferred_language_not_blank_check
    check (
      preferred_language is null
      or btrim(preferred_language) <> ''
    ),
  constraint patients_communication_preference_check
    check (communication_preference in ('sms', 'email', 'both')),
  constraint patients_communication_contact_check
    check (
      (
        communication_preference = 'sms'
        and phone_number is not null
        and btrim(phone_number) <> ''
      )
      or (
        communication_preference = 'email'
        and email is not null
        and btrim(email) <> ''
      )
      or (
        communication_preference = 'both'
        and phone_number is not null
        and btrim(phone_number) <> ''
        and email is not null
        and btrim(email) <> ''
      )
    )
);

create unique index patients_organization_id_external_patient_id_key
  on public.patients (organization_id, external_patient_id)
  where external_patient_id is not null;

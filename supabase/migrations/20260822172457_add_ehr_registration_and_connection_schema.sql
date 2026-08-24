create table public.ehr_app_registrations (
  id uuid not null default gen_random_uuid(),
  vendor text not null,
  environment text not null,
  client_id text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  disabled_at timestamptz,

  constraint ehr_app_registrations_pkey primary key (id),
  constraint ehr_app_registrations_created_by_fkey
    foreign key (created_by)
    references auth.users (id)
    on delete restrict,
  constraint ehr_app_registrations_vendor_trimmed_not_blank_check
    check (
      vendor = pg_catalog.regexp_replace(
        vendor,
        '^[[:space:]]+|[[:space:]]+$',
        '',
        'g'
      )
      and vendor !~ '^[[:space:]]*$'
    ),
  constraint ehr_app_registrations_environment_check
    check (environment in ('sandbox', 'production')),
  constraint ehr_app_registrations_client_id_trimmed_not_blank_check
    check (
      client_id = pg_catalog.regexp_replace(
        client_id,
        '^[[:space:]]+|[[:space:]]+$',
        '',
        'g'
      )
      and client_id !~ '^[[:space:]]*$'
    ),
  constraint ehr_app_registrations_vendor_environment_client_id_key
    unique (vendor, environment, client_id)
);

create index ehr_app_registrations_created_by_idx
  on public.ehr_app_registrations (created_by);

alter table public.ehr_app_registrations enable row level security;

revoke all privileges
  on table public.ehr_app_registrations
  from PUBLIC, anon, authenticated, service_role;

create table public.ehr_connections (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  app_registration_id uuid not null,
  display_name text not null,
  fhir_base_url text not null,
  status text not null default 'pending',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  approved_by uuid,
  approved_at timestamptz,
  disabled_by uuid,
  disabled_at timestamptz,

  constraint ehr_connections_pkey primary key (id),
  constraint ehr_connections_organization_id_fkey
    foreign key (organization_id)
    references public.organizations (id)
    on delete restrict,
  constraint ehr_connections_app_registration_id_fkey
    foreign key (app_registration_id)
    references public.ehr_app_registrations (id)
    on delete restrict,
  constraint ehr_connections_created_by_fkey
    foreign key (created_by)
    references auth.users (id)
    on delete restrict,
  constraint ehr_connections_approved_by_fkey
    foreign key (approved_by)
    references auth.users (id)
    on delete restrict,
  constraint ehr_connections_disabled_by_fkey
    foreign key (disabled_by)
    references auth.users (id)
    on delete restrict,
  constraint ehr_connections_display_name_trimmed_not_blank_check
    check (
      display_name = pg_catalog.regexp_replace(
        display_name,
        '^[[:space:]]+|[[:space:]]+$',
        '',
        'g'
      )
      and display_name !~ '^[[:space:]]*$'
    ),
  constraint ehr_connections_fhir_base_url_trimmed_not_blank_check
    check (
      fhir_base_url = pg_catalog.regexp_replace(
        fhir_base_url,
        '^[[:space:]]+|[[:space:]]+$',
        '',
        'g'
      )
      and fhir_base_url !~ '^[[:space:]]*$'
    ),
  constraint ehr_connections_status_check
    check (status in ('pending', 'active', 'disabled')),
  constraint ehr_connections_approval_metadata_pair_check
    check ((approved_by is null) = (approved_at is null)),
  constraint ehr_connections_disabled_metadata_pair_check
    check ((disabled_by is null) = (disabled_at is null)),
  constraint ehr_connections_lifecycle_check
    check (
      status not in ('pending', 'active', 'disabled')
      or (
        (
          status = 'pending'
          and approved_by is null
          and approved_at is null
          and disabled_by is null
          and disabled_at is null
        )
        or (
          status = 'active'
          and approved_by is not null
          and approved_at is not null
          and disabled_by is null
          and disabled_at is null
        )
        or (
          status = 'disabled'
          and disabled_by is not null
          and disabled_at is not null
        )
      )
    ),
  constraint ehr_connections_organization_registration_fhir_base_url_key
    unique (organization_id, app_registration_id, fhir_base_url)
);

create index ehr_connections_organization_id_idx
  on public.ehr_connections (organization_id);

create index ehr_connections_app_registration_id_idx
  on public.ehr_connections (app_registration_id);

create index ehr_connections_organization_id_status_idx
  on public.ehr_connections (organization_id, status);

create index ehr_connections_created_by_idx
  on public.ehr_connections (created_by);

create index ehr_connections_approved_by_idx
  on public.ehr_connections (approved_by)
  where approved_by is not null;

create index ehr_connections_disabled_by_idx
  on public.ehr_connections (disabled_by)
  where disabled_by is not null;

alter table public.ehr_connections enable row level security;

revoke all privileges
  on table public.ehr_connections
  from PUBLIC, anon, authenticated, service_role;

grant select
  on table public.ehr_connections
  to authenticated;

create policy ehr_connections_select_for_members
on public.ehr_connections
for select
to authenticated
using (
  (select private.is_organization_member(ehr_connections.organization_id))
);

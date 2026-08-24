begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(62);

select has_table(
  'public',
  'ehr_app_registrations',
  'ehr_app_registrations table exists'
);
select has_table(
  'public',
  'ehr_connections',
  'ehr_connections table exists'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_array(
        attribute.attname,
        pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
        attribute.attnotnull,
        pg_catalog.pg_get_expr(default_record.adbin, default_record.adrelid)
      )
      order by attribute.attnum
    )
    from pg_catalog.pg_attribute as attribute
    left join pg_catalog.pg_attrdef as default_record
      on default_record.adrelid = attribute.attrelid
      and default_record.adnum = attribute.attnum
    where attribute.attrelid = 'public.ehr_app_registrations'::regclass
      and attribute.attnum > 0
      and not attribute.attisdropped
  ),
  '[
    ["id", "uuid", true, "gen_random_uuid()"],
    ["vendor", "text", true, null],
    ["environment", "text", true, null],
    ["client_id", "text", true, null],
    ["created_by", "uuid", true, null],
    ["created_at", "timestamp with time zone", true, "now()"],
    ["disabled_at", "timestamp with time zone", false, null]
  ]'::jsonb,
  'ehr_app_registrations has the exact columns, types, nullability, and defaults'
);
select is(
  (
    select jsonb_agg(
      jsonb_build_array(
        attribute.attname,
        pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
        attribute.attnotnull,
        pg_catalog.pg_get_expr(default_record.adbin, default_record.adrelid)
      )
      order by attribute.attnum
    )
    from pg_catalog.pg_attribute as attribute
    left join pg_catalog.pg_attrdef as default_record
      on default_record.adrelid = attribute.attrelid
      and default_record.adnum = attribute.attnum
    where attribute.attrelid = 'public.ehr_connections'::regclass
      and attribute.attnum > 0
      and not attribute.attisdropped
  ),
  '[
    ["id", "uuid", true, "gen_random_uuid()"],
    ["organization_id", "uuid", true, null],
    ["app_registration_id", "uuid", true, null],
    ["display_name", "text", true, null],
    ["fhir_base_url", "text", true, null],
    ["status", "text", true, "''pending''::text"],
    ["created_by", "uuid", true, null],
    ["created_at", "timestamp with time zone", true, "now()"],
    ["approved_by", "uuid", false, null],
    ["approved_at", "timestamp with time zone", false, null],
    ["disabled_by", "uuid", false, null],
    ["disabled_at", "timestamp with time zone", false, null]
  ]'::jsonb,
  'ehr_connections has the exact columns, types, nullability, and defaults'
);

select has_pk(
  'public',
  'ehr_app_registrations',
  'ehr_app_registrations has a primary key'
);
select has_pk(
  'public',
  'ehr_connections',
  'ehr_connections has a primary key'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_array(
        constraint_record.conname,
        source_attribute.attname,
        target_namespace.nspname,
        target_relation.relname,
        target_attribute.attname,
        constraint_record.confdeltype::text
      )
      order by constraint_record.conname
    )
    from pg_catalog.pg_constraint as constraint_record
    inner join pg_catalog.pg_attribute as source_attribute
      on source_attribute.attrelid = constraint_record.conrelid
      and source_attribute.attnum = constraint_record.conkey[1]
    inner join pg_catalog.pg_class as target_relation
      on target_relation.oid = constraint_record.confrelid
    inner join pg_catalog.pg_namespace as target_namespace
      on target_namespace.oid = target_relation.relnamespace
    inner join pg_catalog.pg_attribute as target_attribute
      on target_attribute.attrelid = constraint_record.confrelid
      and target_attribute.attnum = constraint_record.confkey[1]
    where constraint_record.conrelid =
      'public.ehr_app_registrations'::regclass
      and constraint_record.contype = 'f'
  ),
  '[
    ["ehr_app_registrations_created_by_fkey", "created_by", "auth", "users", "id", "r"]
  ]'::jsonb,
  'registration foreign key targets auth.users(id) with restrictive deletion'
);
select is(
  (
    select jsonb_agg(
      jsonb_build_array(
        constraint_record.conname,
        source_attribute.attname,
        target_namespace.nspname,
        target_relation.relname,
        target_attribute.attname,
        constraint_record.confdeltype::text
      )
      order by constraint_record.conname
    )
    from pg_catalog.pg_constraint as constraint_record
    inner join pg_catalog.pg_attribute as source_attribute
      on source_attribute.attrelid = constraint_record.conrelid
      and source_attribute.attnum = constraint_record.conkey[1]
    inner join pg_catalog.pg_class as target_relation
      on target_relation.oid = constraint_record.confrelid
    inner join pg_catalog.pg_namespace as target_namespace
      on target_namespace.oid = target_relation.relnamespace
    inner join pg_catalog.pg_attribute as target_attribute
      on target_attribute.attrelid = constraint_record.confrelid
      and target_attribute.attnum = constraint_record.confkey[1]
    where constraint_record.conrelid = 'public.ehr_connections'::regclass
      and constraint_record.contype = 'f'
  ),
  '[
    ["ehr_connections_app_registration_id_fkey", "app_registration_id", "public", "ehr_app_registrations", "id", "r"],
    ["ehr_connections_approved_by_fkey", "approved_by", "auth", "users", "id", "r"],
    ["ehr_connections_created_by_fkey", "created_by", "auth", "users", "id", "r"],
    ["ehr_connections_disabled_by_fkey", "disabled_by", "auth", "users", "id", "r"],
    ["ehr_connections_organization_id_fkey", "organization_id", "public", "organizations", "id", "r"]
  ]'::jsonb,
  'connection foreign keys target the required rows with restrictive deletion'
);

select is(
  pg_catalog.pg_get_indexdef(
    'public.ehr_connections_organization_id_idx'::regclass
  ),
  'CREATE INDEX ehr_connections_organization_id_idx ON public.ehr_connections USING btree (organization_id)',
  'organization_id index has the required definition'
);
select is(
  pg_catalog.pg_get_indexdef(
    'public.ehr_connections_app_registration_id_idx'::regclass
  ),
  'CREATE INDEX ehr_connections_app_registration_id_idx ON public.ehr_connections USING btree (app_registration_id)',
  'app_registration_id index has the required definition'
);
select is(
  pg_catalog.pg_get_indexdef(
    'public.ehr_connections_organization_id_status_idx'::regclass
  ),
  'CREATE INDEX ehr_connections_organization_id_status_idx ON public.ehr_connections USING btree (organization_id, status)',
  'organization_id and status index has the required definition'
);

select ok(
  (
    select relation.relrowsecurity
    from pg_catalog.pg_class as relation
    where relation.oid = 'public.ehr_app_registrations'::regclass
  ),
  'RLS is enabled on ehr_app_registrations'
);
select ok(
  (
    select relation.relrowsecurity
    from pg_catalog.pg_class as relation
    where relation.oid = 'public.ehr_connections'::regclass
  ),
  'RLS is enabled on ehr_connections'
);
select is(
  (
    select count(*)
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'ehr_app_registrations'
  ),
  0::bigint,
  'ehr_app_registrations has no direct policies'
);
select ok(
  (
    select count(*) = 1
      and bool_and(cmd = 'SELECT')
      and bool_and(roles = array['authenticated']::name[])
      and bool_and(
        qual =
          '( SELECT private.is_organization_member(ehr_connections.organization_id) AS is_organization_member)'
      )
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'ehr_connections'
  ),
  'ehr_connections has only the organization-member select policy'
);

select is(
  (
    select count(*)
    from pg_catalog.pg_class as relation
    cross join lateral pg_catalog.aclexplode(
      coalesce(
        relation.relacl,
        pg_catalog.acldefault('r', relation.relowner)
      )
    ) as privilege
    where relation.oid = 'public.ehr_app_registrations'::regclass
      and privilege.grantee in (
        0,
        pg_catalog.to_regrole('anon')::oid,
        pg_catalog.to_regrole('authenticated')::oid,
        pg_catalog.to_regrole('service_role')::oid
      )
  ),
  0::bigint,
  'browser, PUBLIC, and service roles have no registration privileges'
);
select is(
  (
    select jsonb_agg(
      jsonb_build_array(role_record.rolname, privilege.privilege_type)
      order by role_record.rolname, privilege.privilege_type
    )
    from pg_catalog.pg_class as relation
    cross join lateral pg_catalog.aclexplode(
      coalesce(
        relation.relacl,
        pg_catalog.acldefault('r', relation.relowner)
      )
    ) as privilege
    left join pg_catalog.pg_roles as role_record
      on role_record.oid = privilege.grantee
    where relation.oid = 'public.ehr_connections'::regclass
      and privilege.grantee in (
        0,
        pg_catalog.to_regrole('anon')::oid,
        pg_catalog.to_regrole('authenticated')::oid,
        pg_catalog.to_regrole('service_role')::oid
      )
  ),
  '[["authenticated", "SELECT"]]'::jsonb,
  'authenticated receives SELECT only on ehr_connections'
);

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    'e0000000-0000-0000-0000-000000000001',
    'authenticated', 'authenticated', 'ehr-admin-a@jaycare.test.invalid', '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}', '{}',
    '2026-01-01 00:00:00+00', '2026-01-01 00:00:00+00'
  ),
  (
    'e0000000-0000-0000-0000-000000000002',
    'authenticated', 'authenticated', 'ehr-member-a@jaycare.test.invalid', '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}', '{}',
    '2026-01-01 00:00:00+00', '2026-01-01 00:00:00+00'
  ),
  (
    'e0000000-0000-0000-0000-000000000003',
    'authenticated', 'authenticated', 'ehr-member-b@jaycare.test.invalid', '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}', '{}',
    '2026-01-01 00:00:00+00', '2026-01-01 00:00:00+00'
  ),
  (
    'e0000000-0000-0000-0000-000000000004',
    'authenticated', 'authenticated', 'ehr-unrelated@jaycare.test.invalid', '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}', '{}',
    '2026-01-01 00:00:00+00', '2026-01-01 00:00:00+00'
  );

insert into public.organizations (id, name, organization_type)
values
  (
    'e0100000-0000-0000-0000-000000000001',
    'Synthetic EHR Organization A',
    'clinic'
  ),
  (
    'e0100000-0000-0000-0000-000000000002',
    'Synthetic EHR Organization B',
    'clinic'
  );

insert into public.staff_profiles (user_id, first_name, last_name)
values
  ('e0000000-0000-0000-0000-000000000001', 'Synthetic', 'EhrAdminA'),
  ('e0000000-0000-0000-0000-000000000002', 'Synthetic', 'EhrMemberA'),
  ('e0000000-0000-0000-0000-000000000003', 'Synthetic', 'EhrMemberB');

insert into public.organization_members (
  organization_id,
  user_id,
  membership_role
)
values
  (
    'e0100000-0000-0000-0000-000000000001',
    'e0000000-0000-0000-0000-000000000001',
    'admin'
  ),
  (
    'e0100000-0000-0000-0000-000000000001',
    'e0000000-0000-0000-0000-000000000002',
    'member'
  ),
  (
    'e0100000-0000-0000-0000-000000000002',
    'e0000000-0000-0000-0000-000000000003',
    'member'
  );

select lives_ok(
  $$
    insert into public.ehr_app_registrations (
      id, vendor, environment, client_id, created_by
    ) values (
      'e1000000-0000-0000-0000-000000000001',
      'Synthetic Vendor', 'sandbox', 'synthetic-client-sandbox',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  'sandbox app registration succeeds'
);
select lives_ok(
  $$
    insert into public.ehr_app_registrations (
      id, vendor, environment, client_id, created_by
    ) values (
      'e1000000-0000-0000-0000-000000000002',
      'Synthetic Vendor', 'production', 'synthetic-client-production',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  'production app registration succeeds'
);
select throws_ok(
  $$
    insert into public.ehr_app_registrations (
      vendor, environment, client_id, created_by
    ) values (
      'Synthetic Vendor', 'staging', 'invalid-environment',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_app_registrations" violates check constraint "ehr_app_registrations_environment_check"',
  'registration environment rejects values outside sandbox and production'
);
select throws_ok(
  $$
    insert into public.ehr_app_registrations (
      vendor, environment, client_id, created_by
    ) values (
      E'\t\n', 'sandbox', 'blank-vendor',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_app_registrations" violates check constraint "ehr_app_registrations_vendor_trimmed_not_blank_check"',
  'blank vendor fails'
);
select throws_ok(
  $$
    insert into public.ehr_app_registrations (
      vendor, environment, client_id, created_by
    ) values (
      ' Synthetic Vendor ', 'sandbox', 'untrimmed-vendor',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_app_registrations" violates check constraint "ehr_app_registrations_vendor_trimmed_not_blank_check"',
  'untrimmed vendor fails'
);
select throws_ok(
  $$
    insert into public.ehr_app_registrations (
      vendor, environment, client_id, created_by
    ) values (
      'Synthetic Vendor', 'sandbox', E'\t\n',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_app_registrations" violates check constraint "ehr_app_registrations_client_id_trimmed_not_blank_check"',
  'blank client ID fails'
);
select throws_ok(
  $$
    insert into public.ehr_app_registrations (
      vendor, environment, client_id, created_by
    ) values (
      'Synthetic Vendor', 'sandbox', ' untrimmed-client ',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_app_registrations" violates check constraint "ehr_app_registrations_client_id_trimmed_not_blank_check"',
  'untrimmed client ID fails'
);
select throws_ok(
  $$
    insert into public.ehr_app_registrations (
      vendor, environment, client_id, created_by
    ) values (
      'Synthetic Vendor', 'sandbox', 'synthetic-client-sandbox',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23505,
  'duplicate key value violates unique constraint "ehr_app_registrations_vendor_environment_client_id_key"',
  'duplicate registration metadata fails'
);

select lives_ok(
  $$
    insert into public.ehr_connections (
      id, organization_id, app_registration_id, display_name,
      fhir_base_url, created_by
    ) values (
      'e2000000-0000-0000-0000-000000000001',
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Synthetic Pending Connection', 'https://sandbox-a.test.invalid/fhir',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  'pending lifecycle shape succeeds'
);
select lives_ok(
  $$
    insert into public.ehr_connections (
      id, organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, approved_by, approved_at
    ) values (
      'e2000000-0000-0000-0000-000000000002',
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000002',
      'Synthetic Active Connection', 'https://production-a.test.invalid/fhir',
      'active', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  'active lifecycle shape succeeds'
);
select lives_ok(
  $$
    insert into public.ehr_connections (
      id, organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, disabled_by, disabled_at
    ) values (
      'e2000000-0000-0000-0000-000000000003',
      'e0100000-0000-0000-0000-000000000002',
      'e1000000-0000-0000-0000-000000000001',
      'Synthetic Disabled Connection', 'https://sandbox-b.test.invalid/fhir',
      'disabled', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  'disabled lifecycle shape without prior approval succeeds'
);
select lives_ok(
  $$
    insert into public.ehr_connections (
      id, organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, approved_by, approved_at,
      disabled_by, disabled_at
    ) values (
      'e2000000-0000-0000-0000-000000000004',
      'e0100000-0000-0000-0000-000000000002',
      'e1000000-0000-0000-0000-000000000002',
      'Synthetic Previously Active Connection',
      'https://production-b.test.invalid/fhir',
      'disabled', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001', now(),
      'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  'disabled lifecycle shape may retain prior approval metadata'
);

select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Invalid Status', 'https://invalid-status.test.invalid/fhir',
      'unknown', 'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_status_check"',
  'status rejects values outside pending, active, and disabled'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      E'\t\n', 'https://blank-name.test.invalid/fhir',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_display_name_trimmed_not_blank_check"',
  'blank display name fails'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      ' Untrimmed Name ', 'https://untrimmed-name.test.invalid/fhir',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_display_name_trimmed_not_blank_check"',
  'untrimmed display name fails'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Blank URL', E'\t\n',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_fhir_base_url_trimmed_not_blank_check"',
  'blank FHIR base URL fails'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Untrimmed URL', ' https://untrimmed-url.test.invalid/fhir ',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_fhir_base_url_trimmed_not_blank_check"',
  'untrimmed FHIR base URL fails'
);

select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, approved_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Approval Pair', 'https://approval-pair.test.invalid/fhir',
      'active', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_approval_metadata_pair_check"',
  'approval actor without approval time fails'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, approved_at
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Approval Pair', 'https://approval-time-only.test.invalid/fhir',
      'active', 'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_approval_metadata_pair_check"',
  'approval time without approval actor fails'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, disabled_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Disabled Pair', 'https://disabled-pair.test.invalid/fhir',
      'disabled', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_disabled_metadata_pair_check"',
  'disabled actor without disabled time fails'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, disabled_at
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Disabled Pair', 'https://disabled-time-only.test.invalid/fhir',
      'disabled', 'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_disabled_metadata_pair_check"',
  'disabled time without disabled actor fails'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, approved_by, approved_at
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Pending With Approval', 'https://pending-approved.test.invalid/fhir',
      'pending', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_lifecycle_check"',
  'pending connection cannot contain approval metadata'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, disabled_by, disabled_at
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Pending Disabled', 'https://pending-disabled.test.invalid/fhir',
      'pending', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_lifecycle_check"',
  'pending connection cannot contain disabled metadata'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Active Without Approval', 'https://active-unapproved.test.invalid/fhir',
      'active', 'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_lifecycle_check"',
  'active connection requires approval metadata'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by, approved_by, approved_at,
      disabled_by, disabled_at
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Active And Disabled', 'https://active-disabled.test.invalid/fhir',
      'active', 'e0000000-0000-0000-0000-000000000001',
      'e0000000-0000-0000-0000-000000000001', now(),
      'e0000000-0000-0000-0000-000000000001', now()
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_lifecycle_check"',
  'active connection cannot contain disabled metadata'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, status, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Disabled Without Metadata', 'https://disabled-empty.test.invalid/fhir',
      'disabled', 'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23514,
  'new row for relation "ehr_connections" violates check constraint "ehr_connections_lifecycle_check"',
  'disabled connection requires disabled metadata'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Duplicate Connection', 'https://sandbox-a.test.invalid/fhir',
      'e0000000-0000-0000-0000-000000000001'
    )
  $$,
  23505,
  'duplicate key value violates unique constraint "ehr_connections_organization_registration_fhir_base_url_key"',
  'duplicate organization, registration, and FHIR base URL fails'
);

select is(
  (
    select count(*)
    from public.ehr_connections
    where app_registration_id =
      'e1000000-0000-0000-0000-000000000001'
  ),
  2::bigint,
  'one app registration can be referenced by multiple organizations'
);
select is(
  (
    select count(*)
    from public.ehr_connections
    where organization_id = 'e0100000-0000-0000-0000-000000000001'
  ),
  2::bigint,
  'one organization can have multiple EHR connections'
);

set local role anon;

select throws_ok(
  $$select * from public.ehr_app_registrations$$,
  42501,
  'permission denied for table ehr_app_registrations',
  'anonymous users cannot read app registrations'
);
select throws_ok(
  $$select * from public.ehr_connections$$,
  42501,
  'permission denied for table ehr_connections',
  'anonymous users cannot read connections'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"e0000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$select * from public.ehr_app_registrations$$,
  42501,
  'permission denied for table ehr_app_registrations',
  'authenticated users cannot directly read app registrations'
);
select throws_ok(
  $$
    insert into public.ehr_app_registrations (
      vendor, environment, client_id, created_by
    ) values (
      'Browser Vendor', 'sandbox', 'browser-client',
      'e0000000-0000-0000-0000-000000000002'
    )
  $$,
  42501,
  'permission denied for table ehr_app_registrations',
  'authenticated users cannot directly insert app registrations'
);
select throws_ok(
  $$update public.ehr_app_registrations set disabled_at = now()$$,
  42501,
  'permission denied for table ehr_app_registrations',
  'authenticated users cannot directly update app registrations'
);
select throws_ok(
  $$delete from public.ehr_app_registrations$$,
  42501,
  'permission denied for table ehr_app_registrations',
  'authenticated users cannot directly delete app registrations'
);
select throws_ok(
  $$
    insert into public.ehr_connections (
      organization_id, app_registration_id, display_name,
      fhir_base_url, created_by
    ) values (
      'e0100000-0000-0000-0000-000000000001',
      'e1000000-0000-0000-0000-000000000001',
      'Browser Connection', 'https://browser-write.test.invalid/fhir',
      'e0000000-0000-0000-0000-000000000002'
    )
  $$,
  42501,
  'permission denied for table ehr_connections',
  'authenticated users cannot directly insert connections'
);
select throws_ok(
  $$update public.ehr_connections set display_name = 'Browser Update'$$,
  42501,
  'permission denied for table ehr_connections',
  'authenticated users cannot directly update connections'
);
select throws_ok(
  $$delete from public.ehr_connections$$,
  42501,
  'permission denied for table ehr_connections',
  'authenticated users cannot directly delete connections'
);
select is(
  (
    select count(*)
    from public.ehr_connections
    where organization_id = 'e0100000-0000-0000-0000-000000000001'
  ),
  2::bigint,
  'organization member can read their organization connection metadata'
);
select is(
  (
    select count(*)
    from public.ehr_connections
    where organization_id = 'e0100000-0000-0000-0000-000000000002'
  ),
  0::bigint,
  'membership in one organization does not expose another organization'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"e0000000-0000-0000-0000-000000000003","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.ehr_connections
    where organization_id = 'e0100000-0000-0000-0000-000000000002'
  ),
  2::bigint,
  'another organization member can read only their connection metadata'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"e0000000-0000-0000-0000-000000000004","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (select count(*) from public.ehr_connections),
  0::bigint,
  'unrelated authenticated user cannot read connection metadata'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$select * from public.ehr_app_registrations$$,
  42501,
  'permission denied for table ehr_app_registrations',
  'customer organization-admin status does not expose app registrations'
);

reset role;
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$
    delete from public.ehr_app_registrations
    where id = 'e1000000-0000-0000-0000-000000000001'
  $$,
  23503,
  'update or delete on table "ehr_app_registrations" violates foreign key constraint "ehr_connections_app_registration_id_fkey" on table "ehr_connections"',
  'registration deletion is rejected while connections reference it'
);
select throws_ok(
  $$
    delete from public.organizations
    where id = 'e0100000-0000-0000-0000-000000000001'
  $$,
  23503,
  'update or delete on table "organizations" violates foreign key constraint "ehr_connections_organization_id_fkey" on table "ehr_connections"',
  'organization deletion cannot cascade-delete EHR connections'
);

select * from finish();
rollback;

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(50);

select has_column('public', 'organizations', 'name', 'organizations.name exists');
select has_column(
  'public',
  'organizations',
  'organization_type',
  'organizations.organization_type exists'
);
select has_column(
  'public',
  'organizations',
  'company_phone',
  'organizations.company_phone exists'
);
select has_column(
  'public',
  'organizations',
  'address_line_1',
  'organizations.address_line_1 exists'
);
select has_column(
  'public',
  'organizations',
  'address_line_2',
  'organizations.address_line_2 exists'
);
select has_column('public', 'organizations', 'city', 'organizations.city exists');
select has_column('public', 'organizations', 'state', 'organizations.state exists');
select has_column(
  'public',
  'organizations',
  'postal_code',
  'organizations.postal_code exists'
);
select has_column(
  'public',
  'organizations',
  'country',
  'organizations.country exists'
);
select col_is_null(
  'public',
  'organizations',
  'address_line_2',
  'organizations.address_line_2 is nullable'
);
select col_type_is(
  'public',
  'organizations',
  'company_phone',
  'text',
  'organizations.company_phone stores formatted text'
);
select col_type_is(
  'public',
  'organizations',
  'postal_code',
  'text',
  'organizations.postal_code stores text'
);

select lives_ok(
  $$
    insert into public.organizations (
      id,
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
      '91000000-0000-0000-0000-000000000001',
      'Synthetic Onboarding Organization',
      'clinic',
      '+1 (555) 010-4000 ext. 9',
      '100 Synthetic Way',
      null,
      'Testville',
      'NY',
      '00501-0001',
      'US'
    )
  $$,
  'organization contact and address fields accept formatted text'
);
select lives_ok(
  $$
    update public.organizations
    set company_phone = '+1 555 010 4001',
        address_line_2 = 'Suite 200',
        postal_code = '00501'
    where id = '91000000-0000-0000-0000-000000000001'
  $$,
  'organization contact and address fields remain editable'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    inner join pg_catalog.pg_class as relation
      on relation.oid = constraint_record.conrelid
    inner join pg_catalog.pg_namespace as namespace
      on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relname = 'patients'
      and constraint_record.conname = 'patients_organization_id_fkey'
      and constraint_record.confrelid = 'public.organizations'::regclass
  ),
  'organization-owned records retain their organization foreign key'
);

select is(
  (
    select array_agg(attribute.attname order by attribute.attnum)
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.organization_invites'::regclass
      and attribute.attnum > 0
      and not attribute.attisdropped
  ),
  array[
    'id',
    'organization_id',
    'recipient_email',
    'invite_token_hash',
    'expires_at'
  ]::name[],
  'organization_invites has only the MVP identity, token, and expiry columns'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.organization_invites'::regclass
      and constraint_record.contype = 'p'
      and (
        select array_agg(attribute.attname order by key_column.ordinality)
        from unnest(constraint_record.conkey) with ordinality as key_column(attnum, ordinality)
        inner join pg_catalog.pg_attribute as attribute
          on attribute.attrelid = constraint_record.conrelid
          and attribute.attnum = key_column.attnum
      ) = array['id']::name[]
  ),
  'organization_invites.id remains the primary key'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.organization_invites'::regclass
      and constraint_record.conname = 'organization_invites_organization_id_fkey'
      and constraint_record.confrelid = 'public.organizations'::regclass
  ),
  'organization_invites.organization_id references organizations'
);
select col_not_null(
  'public',
  'organization_invites',
  'recipient_email',
  'organization_invites.recipient_email is NOT NULL'
);
select col_not_null(
  'public',
  'organization_invites',
  'invite_token_hash',
  'organization_invites.invite_token_hash is NOT NULL'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.organization_invites'::regclass
      and constraint_record.conname = 'organization_invites_invite_token_hash_key'
      and constraint_record.contype = 'u'
  ),
  'organization_invites.invite_token_hash is UNIQUE'
);
select ok(
  not exists (
    select 1
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.organization_invites'::regclass
      and attribute.attnum > 0
      and not attribute.attisdropped
      and attribute.attname in ('raw_token', 'token', 'invite_token')
  ),
  'organization_invites has no raw-token column'
);
select ok(
  not pg_catalog.has_table_privilege(
    'anon',
    'public.organization_invites',
    'SELECT'
  ),
  'anon has no SELECT privilege on organization_invites'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.organization_invites',
    'SELECT'
  ),
  'authenticated has no SELECT privilege on organization_invites'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.organization_invites',
    'INSERT'
  ),
  'authenticated has no INSERT privilege on organization_invites'
);
select is(
  (
    select count(*)
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'organization_invites'
  ),
  0::bigint,
  'organization_invites remains backend-controlled without browser policies'
);

select has_column('auth', 'users', 'email', 'auth.users remains the email source');
select has_column(
  'public',
  'staff_profiles',
  'user_id',
  'staff_profiles.user_id exists'
);
select has_column(
  'public',
  'staff_profiles',
  'first_name',
  'staff_profiles.first_name exists'
);
select has_column(
  'public',
  'staff_profiles',
  'last_name',
  'staff_profiles.last_name exists'
);
select has_column(
  'public',
  'staff_profiles',
  'phone_number',
  'staff_profiles.phone_number exists'
);
select col_type_is(
  'public',
  'staff_profiles',
  'phone_number',
  'text',
  'staff_profiles.phone_number stores formatted text'
);
select hasnt_column(
  'public',
  'staff_profiles',
  'job_title',
  'staff_profiles does not require job_title'
);
select hasnt_column(
  'public',
  'staff_profiles',
  'email',
  'staff_profiles does not duplicate auth.users.email'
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
values (
  '90000000-0000-0000-0000-000000000101',
  'authenticated',
  'authenticated',
  'membership-removal@jaycare.test.invalid',
  '',
  '2026-01-01 00:00:00+00',
  '{"provider":"email","providers":["email"]}',
  '{}',
  '2026-01-01 00:00:00+00',
  '2026-01-01 00:00:00+00'
);

select lives_ok(
  $$
    insert into public.staff_profiles (
      user_id,
      first_name,
      last_name,
      phone_number
    )
    values (
      '90000000-0000-0000-0000-000000000101',
      'Synthetic',
      'MembershipRemoval',
      '+1 (555) 010-4101'
    )
  $$,
  'staff profile can be created without job_title or email'
);
select has_column(
  'public',
  'organization_members',
  'membership_role',
  'organization_members retains its membership role column'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.organization_members',
    'INSERT'
  ),
  'authenticated users cannot directly create organization memberships'
);

insert into public.organization_members (
  organization_id,
  user_id,
  membership_role
)
values (
  '91000000-0000-0000-0000-000000000001',
  '90000000-0000-0000-0000-000000000101',
  'admin'
);

insert into public.patients (
  id,
  organization_id,
  first_name,
  last_name,
  date_of_birth,
  email,
  communication_preference
)
values (
  '92000000-0000-0000-0000-000000000001',
  '91000000-0000-0000-0000-000000000001',
  'Synthetic',
  'HistoricalPatient',
  '1990-01-01',
  'historical-patient@jaycare.test.invalid',
  'email'
);

insert into public.visits (
  id,
  organization_id,
  patient_id,
  created_by,
  visit_date
)
values (
  '93000000-0000-0000-0000-000000000001',
  '91000000-0000-0000-0000-000000000001',
  '92000000-0000-0000-0000-000000000001',
  '90000000-0000-0000-0000-000000000101',
  '2026-01-01'
);

insert into public.summaries (
  id,
  organization_id,
  patient_id,
  visit_id,
  content,
  generated_at,
  sent_by,
  sent_at
)
values (
  '94000000-0000-0000-0000-000000000001',
  '91000000-0000-0000-0000-000000000001',
  '92000000-0000-0000-0000-000000000001',
  '93000000-0000-0000-0000-000000000001',
  'Synthetic historical summary.',
  '2026-01-01 12:00:00+00',
  '90000000-0000-0000-0000-000000000101',
  '2026-01-01 12:05:00+00'
);

insert into public.organization_invites (
  id,
  organization_id,
  recipient_email,
  invite_token_hash
)
values (
  '95000000-0000-0000-0000-000000000001',
  '91000000-0000-0000-0000-000000000001',
  'recipient@jaycare.test.invalid',
  'synthetic-sha256-invite-token-hash'
);

select lives_ok(
  $$
    delete from public.organization_members
    where organization_id = '91000000-0000-0000-0000-000000000001'
      and user_id = '90000000-0000-0000-0000-000000000101'
  $$,
  'membership can be deleted without deleting attributed records'
);
select is(
  (
    select count(*)
    from auth.users
    where id = '90000000-0000-0000-0000-000000000101'
  ),
  1::bigint,
  'deleting a membership preserves auth.users'
);
select is(
  (
    select count(*)
    from public.staff_profiles
    where user_id = '90000000-0000-0000-0000-000000000101'
  ),
  1::bigint,
  'deleting a membership preserves staff_profiles'
);
select is(
  (
    select count(*)
    from public.organizations
    where id = '91000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'deleting a membership preserves organizations'
);
select is(
  (
    select count(*)
    from public.visits
    where id = '93000000-0000-0000-0000-000000000001'
      and created_by = '90000000-0000-0000-0000-000000000101'
  ),
  1::bigint,
  'deleting a membership preserves visit creator attribution'
);
select is(
  (
    select count(*)
    from public.summaries
    where id = '94000000-0000-0000-0000-000000000001'
      and sent_by = '90000000-0000-0000-0000-000000000101'
  ),
  1::bigint,
  'deleting a membership preserves summary sender attribution'
);
select is(
  (
    select count(*)
    from public.organization_members
    where organization_id = '91000000-0000-0000-0000-000000000001'
      and user_id = '90000000-0000-0000-0000-000000000101'
  ),
  0::bigint,
  'the organization membership is deleted'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"90000000-0000-0000-0000-000000000101","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.organizations
    where id = '91000000-0000-0000-0000-000000000001'
  ),
  0::bigint,
  'deleting a membership revokes organization access'
);
select is(
  (
    select count(*)
    from public.patients
    where organization_id = '91000000-0000-0000-0000-000000000001'
  ),
  0::bigint,
  'deleting a membership revokes patient access'
);
select is(
  (
    select count(*)
    from public.visits
    where organization_id = '91000000-0000-0000-0000-000000000001'
  ),
  0::bigint,
  'deleting a membership revokes visit access'
);
select is(
  (
    select count(*)
    from public.summaries
    where organization_id = '91000000-0000-0000-0000-000000000001'
  ),
  0::bigint,
  'deleting a membership revokes summary access'
);
select throws_ok(
  $$select invite_token_hash from public.organization_invites$$,
  42501,
  'permission denied for table organization_invites',
  'authenticated users cannot read invite_token_hash'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$select * from public.organization_invites$$,
  42501,
  'permission denied for table organization_invites',
  'anon cannot read organization_invites'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;

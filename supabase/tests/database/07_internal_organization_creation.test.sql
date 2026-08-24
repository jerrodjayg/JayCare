begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(49);

select has_function(
  'public',
  'create_organization_with_invite',
  array[
    'text', 'text', 'text', 'text', 'text', 'text',
    'text', 'text', 'text', 'text', 'text', 'uuid'
  ]::name[],
  'the atomic internal organization creation function exists'
);
select function_returns(
  'public',
  'create_organization_with_invite',
  array[
    'text', 'text', 'text', 'text', 'text', 'text',
    'text', 'text', 'text', 'text', 'text', 'uuid'
  ]::name[],
  'uuid',
  'the function returns only the new organization UUID'
);
select ok(
  (
    select function_record.prosecdef
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.create_organization_with_invite(text,text,text,text,text,text,text,text,text,text,text,uuid)'::regprocedure
  ),
  'the function is SECURITY DEFINER'
);
select is(
  (
    select function_record.proconfig
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.create_organization_with_invite(text,text,text,text,text,text,text,text,text,text,text,uuid)'::regprocedure
  ),
  array['search_path=""']::text[],
  'the function has an empty search_path'
);
select ok(
  not exists (
    select 1
    from pg_catalog.pg_proc as function_record
    cross join lateral pg_catalog.aclexplode(
      coalesce(
        function_record.proacl,
        pg_catalog.acldefault('f', function_record.proowner)
      )
    ) as privilege
    where function_record.oid =
      'public.create_organization_with_invite(text,text,text,text,text,text,text,text,text,text,text,uuid)'::regprocedure
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute the privileged function'
);
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.create_organization_with_invite(text,text,text,text,text,text,text,text,text,text,text,uuid)',
    'EXECUTE'
  ),
  'anon cannot execute the privileged function'
);
select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.create_organization_with_invite(text,text,text,text,text,text,text,text,text,text,text,uuid)',
    'EXECUTE'
  ),
  'authenticated callers can reach the function authorization check'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.organizations',
    'INSERT'
  ),
  'authenticated callers cannot insert organizations directly'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.organization_invites',
    'INSERT'
  ),
  'authenticated callers cannot insert organization invites directly'
);
select has_table(
  'private',
  'internal_organization_creation_requests',
  'the private organization-creation idempotency ledger exists'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'private.internal_organization_creation_requests',
    'SELECT'
  ),
  'authenticated callers cannot read the private idempotency ledger'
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
    'authenticated',
    'authenticated',
    'non-internal-create-test@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    'e0000000-0000-0000-0000-000000000002',
    'authenticated',
    'authenticated',
    'internal-create-test@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  );

insert into public.internal_admins (user_id)
values ('e0000000-0000-0000-0000-000000000002');

set local role anon;
select throws_ok(
  $$
    select public.create_organization_with_invite(
      'Anonymous Org', 'clinic', '+1 555 0100', 'person@example.com',
      '1 Main Street', 'Suite 1', 'Boston', 'MA', '02108', 'United States',
      repeat('a', 64), gen_random_uuid()
    )
  $$,
  42501,
  'permission denied for function create_organization_with_invite',
  'an unauthenticated caller cannot create an organization'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$
    select public.create_organization_with_invite(
      'Customer Org', 'clinic', '+1 555 0100', 'person@example.com',
      '1 Main Street', 'Suite 1', 'Boston', 'MA', '02108', 'United States',
      repeat('b', 64), gen_random_uuid()
    )
  $$,
  42501,
  'Internal administrator access is required',
  'an authenticated non-internal user cannot create an organization'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"e0000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$
    select public.create_organization_with_invite(
      '  Harbor Health  ',
      'clinic',
      '  +44 20 7946 0958  ',
      '  ADMIN@EXAMPLE.COM  ',
      '  10 River Road  ',
      '  Floor 2  ',
      '  London  ',
      '  Greater London  ',
      '  SW1A 1AA  ',
      '  United Kingdom  ',
      repeat('c', 64),
      'f0000000-0000-4000-8000-000000000001'
    )
  $$,
  'an internal admin can atomically create an organization and invite'
);

select throws_ok(
  $$select public.create_organization_with_invite('', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('1', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'organization name is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', '', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('2', 64), gen_random_uuid())$$,
  22023, 'Invalid organization type',
  'organization type is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('3', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'company phone is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '+1 555 0100', '', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('4', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'recipient email is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '+1 555 0100', 'a@example.com', '', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('5', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'address line 1 is required'
);
select lives_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', E'\t\n', 'Boston', 'MA', '02108', 'US', repeat('6', 64), gen_random_uuid())$$,
  'whitespace-only address line 2 may be omitted'
);
select lives_ok(
  $$select public.create_organization_with_invite('Null Address Test', 'clinic', '+1 555 0100', 'null-address@example.com', '1 Main', null, 'Boston', 'MA', '02108', 'US', repeat('a', 64), gen_random_uuid())$$,
  'null address line 2 may be omitted'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', '', 'MA', '02108', 'US', repeat('7', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'city is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', '', '02108', 'US', repeat('8', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'state is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '', 'US', repeat('9', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'ZIP or postal code is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Required Test', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', '', repeat('0', 64), gen_random_uuid())$$,
  22023, 'All organization and recipient fields are required',
  'country is required'
);
select throws_ok(
  $$select public.create_organization_with_invite('Email Test', 'clinic', '+1 555 0100', 'not-an-email', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('d', 64), gen_random_uuid())$$,
  22023, 'Invalid recipient email',
  'an invalid recipient email is rejected'
);
select throws_ok(
  $$select public.create_organization_with_invite('Type Test', 'pharmacy', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('e', 64), gen_random_uuid())$$,
  22023, 'Invalid organization type',
  'an unsupported organization type is rejected'
);
select throws_ok(
  $$select public.create_organization_with_invite('Hash Test', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', 'raw-token-value', gen_random_uuid())$$,
  22023, 'Invalid invite token hash',
  'a raw or malformed invite token is rejected by the database boundary'
);
select throws_ok(
  $$select public.create_organization_with_invite(repeat('x', 201), 'clinic', '+1 555 0100', 'a@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('f', 64), gen_random_uuid())$$,
  22023, 'Organization or recipient field exceeds maximum length',
  'the database boundary rejects values beyond application limits'
);
select throws_ok(
  $$select public.create_organization_with_invite('Address Length Test', 'clinic', '+1 555 0100', 'a@example.com', '1 Main', repeat('x', 251), 'Boston', 'MA', '02108', 'US', repeat('2', 64), gen_random_uuid())$$,
  22023, 'Organization or recipient field exceeds maximum length',
  'the database boundary retains the address line 2 length limit'
);
select throws_ok(
  $$select public.create_organization_with_invite('Duplicate Organization', 'clinic', '+1 555 0100', 'duplicate@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('f', 64), 'f0000000-0000-4000-8000-000000000001')$$,
  'P0001',
  'Organization creation submission has already been processed',
  'replaying the same form submission identifier is rejected'
);
select throws_ok(
  $$select public.create_organization_with_invite('Rolled Back Organization', 'clinic', '+1 555 0100', 'rollback@example.com', '1 Main', 'Suite 1', 'Boston', 'MA', '02108', 'US', repeat('c', 64), gen_random_uuid())$$,
  23505,
  'duplicate key value violates unique constraint "organization_invites_invite_token_hash_key"',
  'a duplicate token hash rejects the whole submission'
);

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select count(*) from public.organizations where name = 'Harbor Health'),
  1::bigint,
  'a valid submission creates exactly one organization'
);
select is(
  (
    select organization_type
    from public.organizations
    where name = 'Harbor Health'
  ),
  'clinic'::text,
  'the selected organization type is stored on the new organization'
);
select ok(
  exists (select 1 from public.organizations where name = 'Harbor Health'),
  'the organization exists immediately after the function returns'
);
select is(
  (
    select count(*)
    from public.organization_invites as invite
    inner join public.organizations as organization
      on organization.id = invite.organization_id
    where organization.name = 'Harbor Health'
  ),
  1::bigint,
  'a valid submission creates exactly one associated invite'
);
select ok(
  exists (
    select 1
    from public.organization_invites as invite
    inner join public.organizations as organization
      on organization.id = invite.organization_id
    where organization.name = 'Harbor Health'
      and invite.organization_id = organization.id
  ),
  'the invite organization_id matches the new organization'
);
select is(
  (
    select invite.recipient_email
    from public.organization_invites as invite
    inner join public.organizations as organization
      on organization.id = invite.organization_id
    where organization.name = 'Harbor Health'
  ),
  'admin@example.com'::text,
  'the recipient email is trimmed and lowercased'
);
select is(
  (
    select invite.invite_token_hash
    from public.organization_invites as invite
    inner join public.organizations as organization
      on organization.id = invite.organization_id
    where organization.name = 'Harbor Health'
  ),
  repeat('c', 64),
  'the supplied SHA-256 digest is stored'
);
select ok(
  (
    select invite.invite_token_hash ~ '^[0-9a-f]{64}$'
    from public.organization_invites as invite
    inner join public.organizations as organization
      on organization.id = invite.organization_id
    where organization.name = 'Harbor Health'
  ),
  'the stored invite value has a lowercase SHA-256 digest shape'
);
select ok(
  not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'organization_invites'
      and column_name in ('invite_token', 'raw_token', 'token')
  ),
  'organization_invites has no column for a raw invite token'
);
select is(
  (select count(*) from public.organizations where name = 'Rolled Back Organization'),
  0::bigint,
  'a failed invite insert leaves no orphan organization'
);
select is(
  (select count(*) from public.organizations where name = 'Duplicate Organization'),
  0::bigint,
  'a replayed submission identifier creates no duplicate organization'
);
select is(
  (select count(*) from public.organizations where name = 'Harbor Health'),
  1::bigint,
  'a duplicate submission does not duplicate the organization'
);
select is(
  (
    select count(*)
    from public.organization_invites
    where invite_token_hash = repeat('c', 64)
  ),
  1::bigint,
  'a duplicate submission does not duplicate the invite'
);
select is(
  (
    select count(*)
    from private.internal_organization_creation_requests
    where submission_id = 'f0000000-0000-4000-8000-000000000001'
  ),
  1::bigint,
  'exactly one private idempotency record exists for the completed form'
);
select is(
  (
    select company_phone || '|' || address_line_1 || '|' || address_line_2
      || '|' || city || '|' || state || '|' || postal_code || '|' || country
    from public.organizations
    where name = 'Harbor Health'
  ),
  '+44 20 7946 0958|10 River Road|Floor 2|London|Greater London|SW1A 1AA|United Kingdom'::text,
  'organization text fields are trimmed without restricting international formats'
);
select is(
  (
    select address_line_2
    from public.organizations
    where name = 'Required Test'
  ),
  null::text,
  'a whitespace-only address line 2 is stored as null'
);
select is(
  (
    select address_line_2
    from public.organizations
    where name = 'Null Address Test'
  ),
  null::text,
  'a null address line 2 is stored as null'
);

select * from finish();
rollback;

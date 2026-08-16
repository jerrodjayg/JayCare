begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(58);

select has_column(
  'public',
  'organization_invites',
  'expires_at',
  'organization invites have an expiry timestamp'
);
select col_not_null(
  'public',
  'organization_invites',
  'expires_at',
  'organization invite expiry is required'
);

select has_function(
  'public',
  'get_organization_invite',
  array['text']::name[],
  'the public invite lookup function exists'
);
select ok(
  (
    select function_record.prosecdef
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.get_organization_invite(text)'::regprocedure
  ),
  'the invite lookup function is SECURITY DEFINER'
);
select is(
  (
    select function_record.proconfig
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.get_organization_invite(text)'::regprocedure
  ),
  array['search_path=""']::text[],
  'the invite lookup function has an empty search_path'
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
      'public.get_organization_invite(text)'::regprocedure
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute the invite lookup function'
);
select ok(
  pg_catalog.has_function_privilege(
    'anon',
    'public.get_organization_invite(text)',
    'EXECUTE'
  ),
  'anon can resolve a bearer invite'
);
select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.get_organization_invite(text)',
    'EXECUTE'
  ),
  'authenticated users can resolve a bearer invite'
);

select has_function(
  'public',
  'accept_organization_invite',
  array['text', 'text', 'text', 'text']::name[],
  'the atomic invite acceptance function exists'
);
select function_returns(
  'public',
  'accept_organization_invite',
  array['text', 'text', 'text', 'text']::name[],
  'uuid',
  'invite acceptance returns only the organization UUID'
);
select ok(
  (
    select function_record.prosecdef
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.accept_organization_invite(text,text,text,text)'::regprocedure
  ),
  'the invite acceptance function is SECURITY DEFINER'
);
select is(
  (
    select function_record.proconfig
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.accept_organization_invite(text,text,text,text)'::regprocedure
  ),
  array['search_path=""']::text[],
  'the invite acceptance function has an empty search_path'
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
      'public.accept_organization_invite(text,text,text,text)'::regprocedure
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute invite acceptance'
);
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.accept_organization_invite(text,text,text,text)',
    'EXECUTE'
  ),
  'anon cannot execute invite acceptance'
);
select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.accept_organization_invite(text,text,text,text)',
    'EXECUTE'
  ),
  'authenticated users can execute invite acceptance'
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
    'a1000000-0000-0000-0000-000000000001',
    'authenticated',
    'authenticated',
    'invited-user@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    'a1000000-0000-0000-0000-000000000002',
    'authenticated',
    'authenticated',
    'wrong-user@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    'a1000000-0000-0000-0000-000000000003',
    'authenticated',
    'authenticated',
    'existing-user@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    'a1000000-0000-0000-0000-000000000004',
    'authenticated',
    'authenticated',
    'duplicate-user@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  );

insert into public.organizations (id, name, organization_type)
values
  ('b1000000-0000-0000-0000-000000000001', 'Invite Health', 'clinic'),
  ('b1000000-0000-0000-0000-000000000002', 'Existing Health', 'hospital'),
  ('b1000000-0000-0000-0000-000000000003', 'Duplicate Health', 'clinic'),
  ('b1000000-0000-0000-0000-000000000004', 'Deleted Invite Health', 'clinic');

insert into public.staff_profiles (
  user_id,
  first_name,
  last_name,
  phone_number
)
values
  (
    'a1000000-0000-0000-0000-000000000003',
    'Existing',
    'Profile',
    '+44 20 7946 0958'
  ),
  (
    'a1000000-0000-0000-0000-000000000004',
    'Duplicate',
    'Member',
    '+81 3 1234 5678'
  );

insert into public.organization_members (
  organization_id,
  user_id,
  membership_role
)
values (
  'b1000000-0000-0000-0000-000000000003',
  'a1000000-0000-0000-0000-000000000004',
  'member'
);

insert into public.organization_invites (
  id,
  organization_id,
  recipient_email,
  invite_token_hash
)
values
  (
    'c1000000-0000-0000-0000-000000000001',
    'b1000000-0000-0000-0000-000000000001',
    'invited-user@jaycare.test.invalid',
    repeat('a', 64)
  ),
  (
    'c1000000-0000-0000-0000-000000000002',
    'b1000000-0000-0000-0000-000000000002',
    'existing-user@jaycare.test.invalid',
    repeat('b', 64)
  ),
  (
    'c1000000-0000-0000-0000-000000000003',
    'b1000000-0000-0000-0000-000000000003',
    'duplicate-user@jaycare.test.invalid',
    repeat('c', 64)
  ),
  (
    'c1000000-0000-0000-0000-000000000004',
    'b1000000-0000-0000-0000-000000000004',
    'deleted-user@jaycare.test.invalid',
    repeat('d', 64)
  );

insert into public.organization_invites (
  id,
  organization_id,
  recipient_email,
  invite_token_hash,
  expires_at
)
values (
  'c1000000-0000-0000-0000-000000000005',
  'b1000000-0000-0000-0000-000000000004',
  'invited-user@jaycare.test.invalid',
  repeat('e', 64),
  now() - interval '1 minute'
);

select ok(
  (
    select expires_at > now()
    from public.organization_invites
    where id = 'c1000000-0000-0000-0000-000000000001'
  ),
  'new organization invites default to a future expiry'
);

delete from public.organization_invites
where id = 'c1000000-0000-0000-0000-000000000004';

set local role anon;
select is(
  (
    select organization_name
    from public.get_organization_invite(repeat('a', 64))
  ),
  'Invite Health'::text,
  'a valid token digest resolves the correct organization name'
);
select is(
  (
    select recipient_email
    from public.get_organization_invite(repeat('a', 64))
  ),
  'invited-user@jaycare.test.invalid'::text,
  'a valid token digest resolves the correct recipient email'
);

reset role;
select is(
  pg_catalog.pg_get_function_result(
    'public.get_organization_invite(text)'::regprocedure
  ),
  'TABLE(organization_name text, recipient_email text)'::text,
  'the lookup result cannot expose the token hash'
);

set local role anon;
select is(
  (select count(*) from public.get_organization_invite('not-a-digest')),
  0::bigint,
  'a malformed digest is rejected'
);
select is(
  (
    select count(*)
    from public.get_organization_invite(
      'raw-token-value-that-must-be-hashed-before-database-lookup'
    )
  ),
  0::bigint,
  'a raw token is not accepted as a database lookup digest'
);
select is(
  (select count(*) from public.get_organization_invite(repeat('d', 64))),
  0::bigint,
  'a deleted invite cannot be resolved'
);
select is(
  (select count(*) from public.get_organization_invite(repeat('e', 64))),
  0::bigint,
  'an expired invite cannot be resolved'
);

reset role;
-- Counted against this file's own fixtures (the b1000000- prefix) rather than
-- every row in the table. supabase/seed.sql arrived with the RAG work and adds
-- organizations of its own, so a global count measured the seed rather than the
-- invite flow. The claim being tested is that acceptance creates no NEW
-- organization, which is what the scoped count actually asserts.
select is(
  (select count(*) from public.organizations
    where id::text like 'b1000000-%'),
  4::bigint,
  'invite lookup does not create an organization'
);

set local role anon;
select throws_ok(
  $$
    select public.accept_organization_invite(
      repeat('a', 64), 'Anon', 'User', '+1 555 0100'
    )
  $$,
  42501,
  'permission denied for function accept_organization_invite',
  'an unauthenticated caller cannot accept an invite'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$
    select public.accept_organization_invite(
      repeat('a', 64), 'Wrong', 'User', '+1 555 0101'
    )
  $$,
  42501,
  'Authenticated account does not match organization invite',
  'an authenticated user cannot substitute their identity for the invited email'
);

reset role;
select is(
  (select count(*) from public.organization_invites where invite_token_hash = repeat('a', 64)),
  1::bigint,
  'an email mismatch does not consume the invite'
);
select is(
  (select count(*) from public.staff_profiles where user_id = 'a1000000-0000-0000-0000-000000000002'),
  0::bigint,
  'an email mismatch creates no profile'
);
select is(
  (select count(*) from public.organization_members where user_id = 'a1000000-0000-0000-0000-000000000002'),
  0::bigint,
  'an email mismatch creates no membership'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$select public.accept_organization_invite(repeat('e', 64), 'Invite', 'User', '+1 555 0102')$$,
  'P0002',
  'Invalid or expired organization invite',
  'an expired invite cannot be accepted'
);

reset role;
select is(
  (select count(*) from public.organization_invites where invite_token_hash = repeat('e', 64)),
  1::bigint,
  'a rejected expired invite is not otherwise mutated'
);

set local role authenticated;
select throws_ok(
  $$select public.accept_organization_invite(repeat('a', 64), '', 'User', '+1 555 0102')$$,
  22023,
  'First name, last name, and phone number are required',
  'first name is required server-side'
);
select throws_ok(
  $$select public.accept_organization_invite(repeat('a', 64), 'Invite', '', '+1 555 0102')$$,
  22023,
  'First name, last name, and phone number are required',
  'last name is required server-side'
);
select throws_ok(
  $$select public.accept_organization_invite(repeat('a', 64), 'Invite', 'User', '')$$,
  22023,
  'First name, last name, and phone number are required',
  'phone number is required server-side'
);

reset role;
select is(
  (select count(*) from public.organization_invites where invite_token_hash = repeat('a', 64)),
  1::bigint,
  'validation failures do not consume the invite'
);

set local role authenticated;
select is(
  public.accept_organization_invite(
    repeat('a', 64),
    '  Invite  ',
    '  User  ',
    '  +49 30 123456  '
  ),
  'b1000000-0000-0000-0000-000000000001'::uuid,
  'the invited authenticated user can accept the invite'
);

reset role;
select is(
  (select count(*) from public.staff_profiles where user_id = 'a1000000-0000-0000-0000-000000000001'),
  1::bigint,
  'successful acceptance creates one staff profile'
);
select is(
  (
    select first_name || '|' || last_name || '|' || phone_number
    from public.staff_profiles
    where user_id = 'a1000000-0000-0000-0000-000000000001'
  ),
  'Invite|User|+49 30 123456'::text,
  'profile text is trimmed without over-restricting an international phone number'
);
select is(
  (select count(*) from public.organization_members where user_id = 'a1000000-0000-0000-0000-000000000001'),
  1::bigint,
  'successful acceptance creates exactly one organization membership'
);
select is(
  (
    select membership_role
    from public.organization_members
    where user_id = 'a1000000-0000-0000-0000-000000000001'
  ),
  'admin'::text,
  'the invited recipient becomes an organization admin'
);
select is(
  (
    select organization_id
    from public.organization_members
    where user_id = 'a1000000-0000-0000-0000-000000000001'
  ),
  'b1000000-0000-0000-0000-000000000001'::uuid,
  'membership uses the organization stored on the invite'
);
select is(
  (select count(*) from public.internal_admins where user_id = 'a1000000-0000-0000-0000-000000000001'),
  0::bigint,
  'invite acceptance does not grant internal admin access'
);
select is(
  (select count(*) from public.organization_invites where invite_token_hash = repeat('a', 64)),
  0::bigint,
  'successful acceptance deletes the invite'
);
select is(
  (select count(*) from public.organizations
    where id::text like 'b1000000-%'),
  4::bigint,
  'invite acceptance does not create an organization'
);

set local role authenticated;
select throws_ok(
  $$select public.accept_organization_invite(repeat('a', 64), 'Invite', 'User', '+49 30 123456')$$,
  'P0002',
  'Invalid or expired organization invite',
  'a successfully consumed invite cannot be reused'
);

reset role;
select is(
  (select count(*) from public.organization_members where user_id = 'a1000000-0000-0000-0000-000000000001'),
  1::bigint,
  'invite replay does not duplicate membership'
);
select is(
  (select count(*) from public.staff_profiles where user_id = 'a1000000-0000-0000-0000-000000000001'),
  1::bigint,
  'invite replay does not duplicate the profile'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-0000-0000-000000000003","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  public.accept_organization_invite(
    repeat('b', 64), 'Changed', 'Name', '+1 555 9999'
  ),
  'b1000000-0000-0000-0000-000000000002'::uuid,
  'an existing authenticated account can accept an invite'
);

reset role;
select is(
  (
    select first_name || '|' || last_name || '|' || phone_number
    from public.staff_profiles
    where user_id = 'a1000000-0000-0000-0000-000000000003'
  ),
  'Existing|Profile|+44 20 7946 0958'::text,
  'an existing staff profile is preserved rather than overwritten'
);
select is(
  (
    select membership_role
    from public.organization_members
    where organization_id = 'b1000000-0000-0000-0000-000000000002'
      and user_id = 'a1000000-0000-0000-0000-000000000003'
  ),
  'admin'::text,
  'an existing account receives admin membership in the invited organization'
);
select is(
  (select count(*) from public.organization_invites where invite_token_hash = repeat('b', 64)),
  0::bigint,
  'the existing-account invite is deleted after success'
);
select is(
  (select count(*) from public.internal_admins where user_id = 'a1000000-0000-0000-0000-000000000003'),
  0::bigint,
  'the existing account receives no internal admin access'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-0000-0000-000000000004","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$
    select public.accept_organization_invite(
      repeat('c', 64), 'Duplicate', 'Member', '+81 3 1234 5678'
    )
  $$,
  23505,
  'Organization membership already exists',
  'a duplicate organization membership is rejected'
);

reset role;
select is(
  (select count(*) from public.organization_invites where invite_token_hash = repeat('c', 64)),
  1::bigint,
  'a failed duplicate-membership transaction does not consume the invite'
);
select is(
  (
    select count(*)
    from public.organization_members
    where organization_id = 'b1000000-0000-0000-0000-000000000003'
      and user_id = 'a1000000-0000-0000-0000-000000000004'
  ),
  1::bigint,
  'a duplicate-membership attempt does not create another row'
);
select is(
  (
    select first_name || '|' || last_name || '|' || phone_number
    from public.staff_profiles
    where user_id = 'a1000000-0000-0000-0000-000000000004'
  ),
  'Duplicate|Member|+81 3 1234 5678'::text,
  'a failed duplicate-membership transaction leaves the profile unchanged'
);
select is(
  (select count(*) from public.organizations
    where id::text like 'b1000000-%'),
  4::bigint,
  'all invite acceptance paths leave the organization count unchanged'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.organization_invites',
    'DELETE'
  ),
  'authenticated users still cannot delete invite rows directly'
);

select * from finish();
rollback;

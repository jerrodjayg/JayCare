begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(28);

select has_table(
  'public',
  'internal_admins',
  'internal_admins table exists'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.internal_admins'::regclass
      and constraint_record.conname = 'internal_admins_pkey'
      and constraint_record.contype = 'p'
      and (
        select array_agg(attribute.attname order by key_column.ordinality)
        from unnest(constraint_record.conkey)
          with ordinality as key_column(attnum, ordinality)
        inner join pg_catalog.pg_attribute as attribute
          on attribute.attrelid = constraint_record.conrelid
          and attribute.attnum = key_column.attnum
      ) = array['user_id']::name[]
  ),
  'internal_admins.user_id is the primary key'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.internal_admins'::regclass
      and constraint_record.conname = 'internal_admins_user_id_fkey'
      and constraint_record.contype = 'f'
      and constraint_record.confrelid = 'auth.users'::regclass
  ),
  'internal_admins.user_id references auth.users.id'
);
select ok(
  (
    select relation.relrowsecurity
    from pg_catalog.pg_class as relation
    where relation.oid = 'public.internal_admins'::regclass
  ),
  'RLS is enabled on internal_admins'
);
select is(
  (
    select count(*)
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'internal_admins'
  ),
  0::bigint,
  'internal_admins has no browser-accessible RLS policies'
);

select ok(
  not pg_catalog.has_table_privilege(
    'anon',
    'public.internal_admins',
    'SELECT'
  ),
  'anon cannot select internal_admins'
);
select ok(
  not pg_catalog.has_table_privilege(
    'anon',
    'public.internal_admins',
    'INSERT'
  ),
  'anon cannot insert internal_admins'
);
select ok(
  not pg_catalog.has_table_privilege(
    'anon',
    'public.internal_admins',
    'UPDATE'
  ),
  'anon cannot update internal_admins'
);
select ok(
  not pg_catalog.has_table_privilege(
    'anon',
    'public.internal_admins',
    'DELETE'
  ),
  'anon cannot delete internal_admins'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.internal_admins',
    'SELECT'
  ),
  'authenticated cannot select internal_admins directly'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.internal_admins',
    'INSERT'
  ),
  'authenticated cannot insert internal_admins directly'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.internal_admins',
    'UPDATE'
  ),
  'authenticated cannot update internal_admins directly'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.internal_admins',
    'DELETE'
  ),
  'authenticated cannot delete internal_admins directly'
);

select has_function(
  'public',
  'is_internal_admin',
  array[]::name[],
  'public.is_internal_admin() exists'
);
select function_returns(
  'public',
  'is_internal_admin',
  array[]::name[],
  'boolean',
  'public.is_internal_admin() returns boolean'
);
select ok(
  (
    select function_record.prosecdef
    from pg_catalog.pg_proc as function_record
    where function_record.oid = 'public.is_internal_admin()'::regprocedure
  ),
  'public.is_internal_admin() is SECURITY DEFINER'
);
select is(
  (
    select function_record.provolatile::text
    from pg_catalog.pg_proc as function_record
    where function_record.oid = 'public.is_internal_admin()'::regprocedure
  ),
  's'::text,
  'public.is_internal_admin() is STABLE'
);
select is(
  (
    select function_record.proconfig
    from pg_catalog.pg_proc as function_record
    where function_record.oid = 'public.is_internal_admin()'::regprocedure
  ),
  array['search_path=""']::text[],
  'public.is_internal_admin() has an empty search_path'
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
    where function_record.oid = 'public.is_internal_admin()'::regprocedure
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute public.is_internal_admin()'
);
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.is_internal_admin()',
    'EXECUTE'
  ),
  'anon cannot execute public.is_internal_admin()'
);
select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.is_internal_admin()',
    'EXECUTE'
  ),
  'authenticated can execute the internal-admin boolean helper'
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
    'd0000000-0000-0000-0000-000000000001',
    'authenticated',
    'authenticated',
    'customer-admin-internal-auth-test@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    'd0000000-0000-0000-0000-000000000002',
    'authenticated',
    'authenticated',
    'admin-internal-auth-test@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  );

insert into public.internal_admins (user_id)
values ('d0000000-0000-0000-0000-000000000002');

insert into public.organizations (id, name, organization_type)
values (
  'd1000000-0000-0000-0000-000000000001',
  'Synthetic Customer Organization',
  'clinic'
);

insert into public.staff_profiles (user_id, first_name, last_name)
values (
  'd0000000-0000-0000-0000-000000000001',
  'Synthetic',
  'CustomerAdmin'
);

insert into public.organization_members (
  organization_id,
  user_id,
  membership_role
)
values (
  'd1000000-0000-0000-0000-000000000001',
  'd0000000-0000-0000-0000-000000000001',
  'admin'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"d0000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  public.is_internal_admin(),
  false,
  'helper returns false for a customer organization admin'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"d0000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  public.is_internal_admin(),
  true,
  'helper returns true when auth.uid() exists in internal_admins'
);
select throws_ok(
  $$select * from public.internal_admins$$,
  42501,
  'permission denied for table internal_admins',
  'an authenticated internal admin cannot list internal admins'
);
select throws_ok(
  $$
    insert into public.internal_admins (user_id)
    values ('d0000000-0000-0000-0000-000000000001')
  $$,
  42501,
  'permission denied for table internal_admins',
  'an authenticated internal admin cannot add another admin'
);
select throws_ok(
  $$
    update public.internal_admins
    set user_id = 'd0000000-0000-0000-0000-000000000001'
    where user_id = 'd0000000-0000-0000-0000-000000000002'
  $$,
  42501,
  'permission denied for table internal_admins',
  'an authenticated internal admin cannot update admin membership'
);
select throws_ok(
  $$
    delete from public.internal_admins
    where user_id = 'd0000000-0000-0000-0000-000000000002'
  $$,
  42501,
  'permission denied for table internal_admins',
  'an authenticated internal admin cannot delete itself'
);

reset role;
select set_config('request.jwt.claims', '', true);

delete from public.internal_admins
where user_id = 'd0000000-0000-0000-0000-000000000002';

select set_config(
  'request.jwt.claims',
  '{"sub":"d0000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  public.is_internal_admin(),
  false,
  'removing an internal_admins row revokes internal authorization'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;

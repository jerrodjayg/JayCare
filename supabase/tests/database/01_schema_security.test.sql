begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(51);

select has_table('public', 'organizations', 'organizations table exists');
select has_table('public', 'staff_profiles', 'staff_profiles table exists');
select has_table(
  'public',
  'organization_members',
  'organization_members table exists'
);
select has_table(
  'public',
  'organization_invites',
  'organization_invites table exists'
);
select has_table('public', 'patients', 'patients table exists');
select has_table('public', 'visits', 'visits table exists');
select has_table('public', 'visit_sources', 'visit_sources table exists');
select has_table('public', 'summaries', 'summaries table exists');
select has_table('public', 'patient_access', 'patient_access table exists');
select has_table(
  'public',
  'organization_sources',
  'organization_sources table exists'
);
select has_table(
  'public',
  'organization_chunks',
  'organization_chunks table exists'
);
select has_table(
  'public',
  'document_chunks',
  'document_chunks table exists'
);
select has_table('public', 'conversations', 'conversations table exists');
select has_table('public', 'messages', 'messages table exists');
select has_table(
  'public',
  'message_sources',
  'message_sources table exists'
);

select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'organizations'
  ),
  'RLS is enabled on organizations'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'staff_profiles'
  ),
  'RLS is enabled on staff_profiles'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'organization_members'
  ),
  'RLS is enabled on organization_members'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'organization_invites'
  ),
  'RLS is enabled on organization_invites'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'patients'
  ),
  'RLS is enabled on patients'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'visits'
  ),
  'RLS is enabled on visits'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'visit_sources'
  ),
  'RLS is enabled on visit_sources'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'summaries'
  ),
  'RLS is enabled on summaries'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'patient_access'
  ),
  'RLS is enabled on patient_access'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'organization_sources'
  ),
  'RLS is enabled on organization_sources'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'organization_chunks'
  ),
  'RLS is enabled on organization_chunks'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'document_chunks'
  ),
  'RLS is enabled on document_chunks'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'conversations'
  ),
  'RLS is enabled on conversations'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'messages'
  ),
  'RLS is enabled on messages'
);
select ok(
  (
    select c.relrowsecurity
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'message_sources'
  ),
  'RLS is enabled on message_sources'
);

select has_function(
  'private',
  'is_organization_member',
  array['uuid']::name[],
  'private.is_organization_member(uuid) exists'
);
select function_returns(
  'private',
  'is_organization_member',
  array['uuid']::name[],
  'boolean',
  'private.is_organization_member(uuid) returns boolean'
);
select has_function(
  'private',
  'is_organization_admin',
  array['uuid']::name[],
  'private.is_organization_admin(uuid) exists'
);
select function_returns(
  'private',
  'is_organization_admin',
  array['uuid']::name[],
  'boolean',
  'private.is_organization_admin(uuid) returns boolean'
);
select has_function(
  'private',
  'shares_organization_with_user',
  array['uuid']::name[],
  'private.shares_organization_with_user(uuid) exists'
);
select function_returns(
  'private',
  'shares_organization_with_user',
  array['uuid']::name[],
  'boolean',
  'private.shares_organization_with_user(uuid) returns boolean'
);

select ok(
  (
    select p.prosecdef
    from pg_catalog.pg_proc as p
    inner join pg_catalog.pg_namespace as n
      on n.oid = p.pronamespace
    where p.oid = pg_catalog.to_regprocedure(
      'private.is_organization_member(uuid)'
    )
  ),
  'private.is_organization_member(uuid) is SECURITY DEFINER'
);
select ok(
  (
    select p.prosecdef
    from pg_catalog.pg_proc as p
    inner join pg_catalog.pg_namespace as n
      on n.oid = p.pronamespace
    where p.oid = pg_catalog.to_regprocedure(
      'private.is_organization_admin(uuid)'
    )
  ),
  'private.is_organization_admin(uuid) is SECURITY DEFINER'
);
select ok(
  (
    select p.prosecdef
    from pg_catalog.pg_proc as p
    inner join pg_catalog.pg_namespace as n
      on n.oid = p.pronamespace
    where p.oid = pg_catalog.to_regprocedure(
      'private.shares_organization_with_user(uuid)'
    )
  ),
  'private.shares_organization_with_user(uuid) is SECURITY DEFINER'
);

select ok(
  not exists (
    select 1
    from pg_catalog.pg_proc as p
    inner join pg_catalog.pg_namespace as n
      on n.oid = p.pronamespace
    cross join lateral pg_catalog.aclexplode(
      coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
    ) as privilege
    where n.nspname = 'private'
      and p.proname = 'is_organization_member'
      and pg_catalog.pg_get_function_identity_arguments(p.oid) = 'uuid'
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute private.is_organization_member(uuid)'
);
select ok(
  not exists (
    select 1
    from pg_catalog.pg_proc as p
    inner join pg_catalog.pg_namespace as n
      on n.oid = p.pronamespace
    cross join lateral pg_catalog.aclexplode(
      coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
    ) as privilege
    where n.nspname = 'private'
      and p.proname = 'is_organization_admin'
      and pg_catalog.pg_get_function_identity_arguments(p.oid) = 'uuid'
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute private.is_organization_admin(uuid)'
);
select ok(
  not exists (
    select 1
    from pg_catalog.pg_proc as p
    inner join pg_catalog.pg_namespace as n
      on n.oid = p.pronamespace
    cross join lateral pg_catalog.aclexplode(
      coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
    ) as privilege
    where n.nspname = 'private'
      and p.proname = 'shares_organization_with_user'
      and pg_catalog.pg_get_function_identity_arguments(p.oid) = 'uuid'
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute private.shares_organization_with_user(uuid)'
);

select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'private.is_organization_member(uuid)',
    'EXECUTE'
  ),
  'anon cannot execute private.is_organization_member(uuid)'
);
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'private.is_organization_admin(uuid)',
    'EXECUTE'
  ),
  'anon cannot execute private.is_organization_admin(uuid)'
);
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'private.shares_organization_with_user(uuid)',
    'EXECUTE'
  ),
  'anon cannot execute private.shares_organization_with_user(uuid)'
);

select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'private.is_organization_member(uuid)',
    'EXECUTE'
  ),
  'authenticated can execute private.is_organization_member(uuid)'
);
select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'private.is_organization_admin(uuid)',
    'EXECUTE'
  ),
  'authenticated can execute private.is_organization_admin(uuid)'
);
select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'private.shares_organization_with_user(uuid)',
    'EXECUTE'
  ),
  'authenticated can execute private.shares_organization_with_user(uuid)'
);

select is(
  (
    select count(*)
    from pg_catalog.pg_class as c
    inner join pg_catalog.pg_namespace as n
      on n.oid = c.relnamespace
    cross join lateral pg_catalog.aclexplode(
      coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
    ) as privilege
    where n.nspname = 'public'
      and c.relname = 'patient_access'
      and privilege.grantee in (
        pg_catalog.to_regrole('anon')::oid,
        pg_catalog.to_regrole('authenticated')::oid
      )
  ),
  0::bigint,
  'patient_access has no direct table privileges for anon or authenticated'
);

select is(
  (
    select count(*)
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'patient_access'
      and roles && array['public', 'anon', 'authenticated']::name[]
  ),
  0::bigint,
  'patient_access has no policy applicable to anon or authenticated'
);

select is(
  (
    select count(*)
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and (
        pg_catalog.regexp_replace(
          lower(coalesce(qual, '')),
          '[[:space:]()]',
          '',
          'g'
        ) in ('true', 'true::boolean')
        or pg_catalog.regexp_replace(
          lower(coalesce(with_check, '')),
          '[[:space:]()]',
          '',
          'g'
        ) in ('true', 'true::boolean')
      )
  ),
  0::bigint,
  'public schema has no unconditional true RLS policy expression'
);

select * from finish();
rollback;

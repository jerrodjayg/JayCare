begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(39);

-- ---------------------------------------------------------------------------
-- Schema surface
-- ---------------------------------------------------------------------------

select has_column(
  'public',
  'organization_sources',
  'approved_at',
  'organization_sources records an approval timestamp'
);
select has_column(
  'public',
  'organization_sources',
  'approved_by',
  'organization_sources records who approved it'
);
select has_column(
  'public',
  'document_chunks',
  'embedding_model',
  'document_chunks records which model produced its vector'
);
select has_column(
  'public',
  'organization_chunks',
  'embedding_model',
  'organization_chunks records which model produced its vector'
);

select has_function(
  'public',
  'match_document_chunks',
  array['uuid', 'uuid', 'uuid', 'vector', 'text', 'integer', 'double precision']::name[],
  'the visit similarity search function exists'
);
select has_function(
  'public',
  'match_organization_chunks',
  array['uuid', 'vector', 'text', 'integer', 'double precision']::name[],
  'the organization similarity search function exists'
);

-- SECURITY INVOKER is the whole reason RLS still applies inside these functions.
-- If either ever flips to SECURITY DEFINER, tenant isolation silently collapses
-- to whatever the WHERE clause happens to enforce.
select ok(
  not (
    select function_record.prosecdef
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.match_document_chunks(uuid,uuid,uuid,vector,text,integer,double precision)'::regprocedure
  ),
  'match_document_chunks is SECURITY INVOKER so RLS still applies'
);
select ok(
  not (
    select function_record.prosecdef
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.match_organization_chunks(uuid,vector,text,integer,double precision)'::regprocedure
  ),
  'match_organization_chunks is SECURITY INVOKER so RLS still applies'
);

-- Asserted by content rather than exact string equality: Postgres normalizes the
-- stored SET clause, and the point is that a search_path is pinned at all.
select ok(
  (
    select function_record.proconfig[1] like 'search_path=%public%'
    from pg_catalog.pg_proc as function_record
    where function_record.oid =
      'public.match_document_chunks(uuid,uuid,uuid,vector,text,integer,double precision)'::regprocedure
  ),
  'match_document_chunks pins a search_path that resolves public'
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
      'public.match_document_chunks(uuid,uuid,uuid,vector,text,integer,double precision)'::regprocedure
      and privilege.grantee = 0
      and privilege.privilege_type = 'EXECUTE'
  ),
  'match_document_chunks is not executable by PUBLIC'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_proc as function_record
    cross join lateral pg_catalog.aclexplode(
      coalesce(
        function_record.proacl,
        pg_catalog.acldefault('f', function_record.proowner)
      )
    ) as privilege
    where function_record.oid =
      'public.match_document_chunks(uuid,uuid,uuid,vector,text,integer,double precision)'::regprocedure
      and privilege.grantee = 'authenticated'::regrole
      and privilege.privilege_type = 'EXECUTE'
  ),
  'match_document_chunks is executable by authenticated'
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
      'public.match_organization_chunks(uuid,vector,text,integer,double precision)'::regprocedure
      and privilege.grantee = 'anon'::regrole
      and privilege.privilege_type = 'EXECUTE'
  ),
  'match_organization_chunks is not executable by anon'
);

-- ---------------------------------------------------------------------------
-- Fixture
--
-- Every embedding below is the identical unit vector [1,0,0], so every chunk is
-- a perfect similarity match. Any chunk that must not be returned can therefore
-- only be excluded by scoping — the ranking cannot mask a broken filter.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000801', 'authenticated', 'authenticated',
    'rag-a@jaycare.test.invalid', '', '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}', '{}',
    '2026-01-01 00:00:00+00', '2026-01-01 00:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000000802', 'authenticated', 'authenticated',
    'rag-b@jaycare.test.invalid', '', '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}', '{}',
    '2026-01-01 00:00:00+00', '2026-01-01 00:00:00+00'
  );

insert into public.staff_profiles (user_id, first_name, last_name)
values
  ('00000000-0000-0000-0000-000000000801', 'Ada', 'Alpha'),
  ('00000000-0000-0000-0000-000000000802', 'Bo', 'Beta');

insert into public.organizations (id, name, organization_type)
values
  ('00000000-0000-0000-0000-0000000008a1', 'Alpha Clinic', 'clinic'),
  ('00000000-0000-0000-0000-0000000008b1', 'Beta Clinic', 'clinic');

insert into public.organization_members (organization_id, user_id, membership_role)
values
  ('00000000-0000-0000-0000-0000000008a1', '00000000-0000-0000-0000-000000000801', 'admin'),
  ('00000000-0000-0000-0000-0000000008b1', '00000000-0000-0000-0000-000000000802', 'admin');

insert into public.patients (
  id, organization_id, first_name, last_name, date_of_birth,
  phone_number, communication_preference
)
values
  (
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-0000000008a1',
    'Pat', 'Alpha', '1990-01-01', '555-0101', 'sms'
  ),
  (
    '00000000-0000-0000-0000-0000000008b2', '00000000-0000-0000-0000-0000000008b1',
    'Pat', 'Beta', '1990-01-01', '555-0102', 'sms'
  );

insert into public.visits (
  id, organization_id, patient_id, created_by, visit_date
)
values
  (
    '00000000-0000-0000-0000-0000000008a3', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-000000000801',
    '2026-01-02'
  ),
  -- Same patient, different visit.
  (
    '00000000-0000-0000-0000-0000000008a4', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-000000000801',
    '2026-01-03'
  ),
  (
    '00000000-0000-0000-0000-0000000008b3', '00000000-0000-0000-0000-0000000008b1',
    '00000000-0000-0000-0000-0000000008b2', '00000000-0000-0000-0000-000000000802',
    '2026-01-04'
  );

insert into public.visit_sources (
  id, organization_id, patient_id, visit_id, source_type, source_text
)
values
  (
    '00000000-0000-0000-0000-0000000008a5', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-0000000008a3',
    'discharge_instructions', 'target visit content'
  ),
  (
    '00000000-0000-0000-0000-0000000008a6', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-0000000008a4',
    'discharge_instructions', 'other visit content'
  ),
  (
    '00000000-0000-0000-0000-0000000008b5', '00000000-0000-0000-0000-0000000008b1',
    '00000000-0000-0000-0000-0000000008b2', '00000000-0000-0000-0000-0000000008b3',
    'discharge_instructions', 'other organization content'
  );

insert into public.document_chunks (
  id, organization_id, patient_id, visit_id, visit_source_id,
  content, embedding, chunk_index, embedding_model
)
values
  (
    '00000000-0000-0000-0000-0000000008c1', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-0000000008a3',
    '00000000-0000-0000-0000-0000000008a5',
    'target visit content', '[1,0,0]', 0, 'test/model'
  ),
  (
    '00000000-0000-0000-0000-0000000008c2', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-0000000008a4',
    '00000000-0000-0000-0000-0000000008a6',
    'other visit content', '[1,0,0]', 0, 'test/model'
  ),
  (
    '00000000-0000-0000-0000-0000000008c3', '00000000-0000-0000-0000-0000000008b1',
    '00000000-0000-0000-0000-0000000008b2', '00000000-0000-0000-0000-0000000008b3',
    '00000000-0000-0000-0000-0000000008b5',
    'other organization content', '[1,0,0]', 0, 'test/model'
  ),
  -- Same source and position as the first chunk but a different model, which the
  -- widened uniqueness rule must allow and retrieval must never mix in.
  (
    '00000000-0000-0000-0000-0000000008c4', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008a2', '00000000-0000-0000-0000-0000000008a3',
    '00000000-0000-0000-0000-0000000008a5',
    'target visit content', '[1,0,0,0]', 0, 'other/model'
  );

insert into public.organization_sources (
  id, organization_id, uploaded_by, source_type, title, source_text,
  approved_at, approved_by
)
values
  (
    '00000000-0000-0000-0000-0000000008d1', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-000000000801', 'contact_information',
    'Approved knowledge', 'approved organization content',
    now(), '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-0000000008d2', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-000000000801', 'facility_information',
    'Draft knowledge', 'unapproved organization content',
    null, null
  ),
  (
    '00000000-0000-0000-0000-0000000008d3', '00000000-0000-0000-0000-0000000008b1',
    '00000000-0000-0000-0000-000000000802', 'contact_information',
    'Other organization knowledge', 'other organization approved content',
    now(), '00000000-0000-0000-0000-000000000802'
  );

insert into public.organization_chunks (
  id, organization_id, organization_source_id, content, embedding,
  chunk_index, embedding_model
)
values
  (
    '00000000-0000-0000-0000-0000000008e1', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008d1', 'approved organization content',
    '[1,0,0]', 0, 'test/model'
  ),
  (
    '00000000-0000-0000-0000-0000000008e2', '00000000-0000-0000-0000-0000000008a1',
    '00000000-0000-0000-0000-0000000008d2', 'unapproved organization content',
    '[1,0,0]', 0, 'test/model'
  ),
  (
    '00000000-0000-0000-0000-0000000008e3', '00000000-0000-0000-0000-0000000008b1',
    '00000000-0000-0000-0000-0000000008d3', 'other organization approved content',
    '[1,0,0]', 0, 'test/model'
  );

-- ---------------------------------------------------------------------------
-- Constraints
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    update public.organization_sources
    set approved_at = now()
    where id = '00000000-0000-0000-0000-0000000008d2'
  $$,
  '23514',
  null,
  'approving a source without recording the approver is rejected'
);

select throws_ok(
  $$
    insert into public.document_chunks (
      organization_id, patient_id, visit_id, visit_source_id,
      content, embedding, chunk_index, embedding_model
    )
    values (
      '00000000-0000-0000-0000-0000000008a1', '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3', '00000000-0000-0000-0000-0000000008a5',
      'untagged', '[1,0,0]', 90, null
    )
  $$,
  '23514',
  null,
  'storing a vector without naming its model is rejected'
);

select lives_ok(
  $$
    insert into public.document_chunks (
      organization_id, patient_id, visit_id, visit_source_id,
      content, embedding, chunk_index, embedding_model
    )
    values (
      '00000000-0000-0000-0000-0000000008a1', '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3', '00000000-0000-0000-0000-0000000008a5',
      'third model', '[1,0]', 0, 'third/model'
    )
  $$,
  'the same source position can hold one chunk per embedding model'
);

select throws_ok(
  $$
    insert into public.document_chunks (
      organization_id, patient_id, visit_id, visit_source_id,
      content, embedding, chunk_index, embedding_model
    )
    values (
      '00000000-0000-0000-0000-0000000008a1', '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3', '00000000-0000-0000-0000-0000000008a5',
      'duplicate', '[1,0,0]', 0, 'test/model'
    )
  $$,
  '23505',
  null,
  'the same source position cannot hold two chunks from the same model'
);

-- ---------------------------------------------------------------------------
-- Isolation, as an authenticated member of organization Alpha
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000801","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  1::bigint,
  'visit search returns only the requested visit despite identical vectors'
);

select is(
  (
    select chunk_id
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  '00000000-0000-0000-0000-0000000008c1'::uuid,
  'visit search returns the chunk belonging to the requested visit'
);

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a4',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  1::bigint,
  'the other visit returns its own chunk only'
);

-- The caller is not a member of Beta, so RLS should hide it entirely even though
-- the arguments are well formed and the vectors match perfectly.
select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008b1',
      '00000000-0000-0000-0000-0000000008b2',
      '00000000-0000-0000-0000-0000000008b3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  0::bigint,
  'a member of one organization cannot search another organization''s visit'
);

-- A caller who splices their own organization id onto another organization's
-- visit must still get nothing.
select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008b2',
      '00000000-0000-0000-0000-0000000008b3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  0::bigint,
  'mismatched organization and visit arguments return nothing'
);

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'no/such/model',
      50,
      0
    )
  ),
  0::bigint,
  'chunks from a different embedding model are never compared'
);

select is(
  (
    select count(*)
    from public.match_organization_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  1::bigint,
  'organization search returns approved knowledge only'
);

select is(
  (
    select chunk_id
    from public.match_organization_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  '00000000-0000-0000-0000-0000000008e1'::uuid,
  'the unapproved document is excluded even though it matches perfectly'
);

select is(
  (
    select count(*)
    from public.match_organization_chunks(
      '00000000-0000-0000-0000-0000000008b1',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  0::bigint,
  'a member of one organization cannot search another organization''s knowledge'
);

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0.99
    )
  ),
  1::bigint,
  'the similarity floor keeps a perfect match'
);

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[0,1,0]'::vector,
      'test/model',
      50,
      0.5
    )
  ),
  0::bigint,
  'an orthogonal query is filtered out by the similarity floor'
);

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'test/model',
      0,
      0
    )
  ),
  1::bigint,
  'a zero match count is clamped to at least one row rather than erroring'
);

reset role;
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Isolation, as an authenticated member of organization Beta
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000802","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  0::bigint,
  'the reverse direction is blocked too'
);

select is(
  (
    select count(*)
    from public.match_organization_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  0::bigint,
  'Beta cannot read Alpha approved knowledge'
);

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008b1',
      '00000000-0000-0000-0000-0000000008b2',
      '00000000-0000-0000-0000-0000000008b3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  1::bigint,
  'Beta can still search its own visit'
);

reset role;
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- An authenticated user with no membership at all
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000803', 'authenticated', 'authenticated',
  'rag-outsider@jaycare.test.invalid', '', '2026-01-01 00:00:00+00',
  '{"provider":"email","providers":["email"]}', '{}',
  '2026-01-01 00:00:00+00', '2026-01-01 00:00:00+00'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000803","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  0::bigint,
  'an unaffiliated authenticated user retrieves no visit chunks'
);

select is(
  (
    select count(*)
    from public.match_organization_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  ),
  0::bigint,
  'an unaffiliated authenticated user retrieves no organization chunks'
);

reset role;
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- The anonymous role
-- ---------------------------------------------------------------------------

set local role anon;

select throws_ok(
  $$
    select count(*)
    from public.match_document_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '00000000-0000-0000-0000-0000000008a2',
      '00000000-0000-0000-0000-0000000008a3',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  $$,
  '42501',
  null,
  'the anonymous role cannot execute visit similarity search'
);

select throws_ok(
  $$
    select count(*)
    from public.match_organization_chunks(
      '00000000-0000-0000-0000-0000000008a1',
      '[1,0,0]'::vector,
      'test/model',
      50,
      0
    )
  $$,
  '42501',
  null,
  'the anonymous role cannot execute organization similarity search'
);

reset role;

-- ---------------------------------------------------------------------------
-- The DELETE privilege re-ingestion depends on
--
-- Runs last because it mutates the fixture. Re-ingesting a source must be able
-- to clear that model's old chunks, but only within the caller's organization.
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000801","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$
    delete from public.document_chunks
    where id = '00000000-0000-0000-0000-0000000008c3'
  $$,
  'a cross-organization chunk delete is a silent no-op rather than an error'
);

select lives_ok(
  $$
    delete from public.document_chunks
    where id = '00000000-0000-0000-0000-0000000008c2'
  $$,
  'a member can delete a chunk inside their own organization'
);

reset role;
select set_config('request.jwt.claims', '', true);

-- Counted as the owner, because an authenticated SELECT would be RLS-filtered
-- and so would report 0 whether or not the row actually survived.
select is(
  (
    select count(*)
    from public.document_chunks
    where id = '00000000-0000-0000-0000-0000000008c3'
  ),
  1::bigint,
  'the other organization''s chunk survived the delete attempt'
);

select is(
  (
    select count(*)
    from public.document_chunks
    where id = '00000000-0000-0000-0000-0000000008c2'
  ),
  0::bigint,
  'the member''s own chunk was really deleted, so re-ingestion can replace vectors'
);

select * from finish();

rollback;

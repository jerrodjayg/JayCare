begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(23);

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
    '80000000-0000-0000-0000-000000000101',
    'authenticated',
    'authenticated',
    'constraint-member-a@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    '80000000-0000-0000-0000-000000000201',
    'authenticated',
    'authenticated',
    'constraint-member-b@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  );

insert into public.organizations (
  id,
  name,
  organization_type,
  default_communication_channel
)
values
  (
    '81000000-0000-0000-0000-000000000001',
    'Synthetic Constraint Organization A',
    'clinic',
    'email'
  ),
  (
    '81000000-0000-0000-0000-000000000002',
    'Synthetic Constraint Organization B',
    'clinic',
    'email'
  );

insert into public.staff_profiles (
  user_id,
  first_name,
  last_name,
  job_title
)
values
  (
    '80000000-0000-0000-0000-000000000101',
    'Synthetic',
    'ConstraintMemberA',
    'Test Member'
  ),
  (
    '80000000-0000-0000-0000-000000000201',
    'Synthetic',
    'ConstraintMemberB',
    'Test Member'
  );

insert into public.organization_members (
  organization_id,
  user_id,
  membership_role
)
values
  (
    '81000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'member'
  ),
  (
    '81000000-0000-0000-0000-000000000002',
    '80000000-0000-0000-0000-000000000201',
    'member'
  );

insert into public.patients (
  id,
  organization_id,
  external_patient_id,
  first_name,
  last_name,
  date_of_birth,
  email,
  communication_preference
)
values
  (
    '82000000-0000-0000-0000-000000000001',
    '81000000-0000-0000-0000-000000000001',
    'constraint-patient-a',
    'Synthetic',
    'ConstraintPatientA',
    '1990-01-01',
    'constraint-patient-a@jaycare.test.invalid',
    'email'
  ),
  (
    '82000000-0000-0000-0000-000000000002',
    '81000000-0000-0000-0000-000000000002',
    'constraint-patient-b',
    'Synthetic',
    'ConstraintPatientB',
    '1991-01-01',
    'constraint-patient-b@jaycare.test.invalid',
    'email'
  );

insert into public.visits (
  id,
  organization_id,
  patient_id,
  created_by,
  external_visit_id,
  visit_date,
  summary_title
)
values
  (
    '83000000-0000-0000-0000-000000000001',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-conversation-unique',
    '2026-01-01',
    'Conversation Unique Constraint'
  ),
  (
    '83000000-0000-0000-0000-000000000002',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-message-rls',
    '2026-01-02',
    'Message RLS Constraint'
  ),
  (
    '83000000-0000-0000-0000-000000000003',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-cross-conversation-valid',
    '2026-01-03',
    'Cross Conversation Valid'
  ),
  (
    '83000000-0000-0000-0000-000000000004',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-cross-conversation-invalid',
    '2026-01-04',
    'Cross Conversation Invalid'
  ),
  (
    '83000000-0000-0000-0000-000000000005',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-source-integrity',
    '2026-01-05',
    'Source Integrity'
  ),
  (
    '83000000-0000-0000-0000-000000000006',
    '81000000-0000-0000-0000-000000000002',
    '82000000-0000-0000-0000-000000000002',
    '80000000-0000-0000-0000-000000000201',
    'constraint-organization-b',
    '2026-01-06',
    'Organization B Constraint'
  ),
  (
    '83000000-0000-0000-0000-000000000007',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-summary-unsent',
    '2026-01-07',
    'Summary Unsent'
  ),
  (
    '83000000-0000-0000-0000-000000000008',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-summary-sent',
    '2026-01-08',
    'Summary Sent'
  ),
  (
    '83000000-0000-0000-0000-000000000009',
    '81000000-0000-0000-0000-000000000001',
    '82000000-0000-0000-0000-000000000001',
    '80000000-0000-0000-0000-000000000101',
    'constraint-summary-invalid',
    '2026-01-09',
    'Summary Invalid'
  );

insert into public.conversations (
  id,
  organization_id,
  patient_id,
  visit_id
)
values (
  '84000000-0000-0000-0000-000000000002',
  '81000000-0000-0000-0000-000000000001',
  '82000000-0000-0000-0000-000000000001',
  '83000000-0000-0000-0000-000000000002'
);

select lives_ok(
  $$
    insert into public.conversations (
      id,
      organization_id,
      patient_id,
      visit_id
    )
    values (
      '84000000-0000-0000-0000-000000000001',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000001'
    )
  $$,
  'first conversation for a visit succeeds'
);
select throws_ok(
  $$
    insert into public.conversations (
      id,
      organization_id,
      patient_id,
      visit_id
    )
    values (
      '84000000-0000-0000-0000-000000000011',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000001'
    )
  $$,
  23505,
  'duplicate key value violates unique constraint "conversations_visit_id_key"',
  'second conversation for a visit fails on conversations_visit_id_key'
);
select col_not_null(
  'public',
  'conversations',
  'visit_id',
  'conversations.visit_id is NOT NULL'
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
      and relation.relname = 'conversations'
      and constraint_record.conname = 'conversations_visit_id_key'
      and constraint_record.contype = 'u'
  ),
  'conversations_visit_id_key unique constraint exists'
);

select lives_ok(
  $$
    insert into public.visits (
      id,
      organization_id,
      patient_id,
      created_by,
      external_visit_id,
      visit_date
    )
    values (
      '83000000-0000-0000-0000-000000000010',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '80000000-0000-0000-0000-000000000101',
      'constraint-valid-tenant-visit',
      '2026-01-10'
    )
  $$,
  'visit with a patient from the same organization succeeds'
);
select throws_ok(
  $$
    insert into public.visits (
      id,
      organization_id,
      patient_id,
      created_by,
      external_visit_id,
      visit_date
    )
    values (
      '83000000-0000-0000-0000-000000000011',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000002',
      '80000000-0000-0000-0000-000000000101',
      'constraint-cross-tenant-visit',
      '2026-01-11'
    )
  $$,
  23503,
  'insert or update on table "visits" violates foreign key constraint "visits_patient_fkey"',
  'visit with a patient from another organization fails on visits_patient_fkey'
);

select lives_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content,
      generated_at
    )
    values (
      '85000000-0000-0000-0000-000000000001',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000007',
      'Synthetic unsent summary.',
      '2026-01-07 12:00:00+00'
    )
  $$,
  'summary with both sent fields null succeeds'
);
select lives_ok(
  $$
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
      '85000000-0000-0000-0000-000000000002',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000008',
      'Synthetic sent summary.',
      '2026-01-08 12:00:00+00',
      '80000000-0000-0000-0000-000000000101',
      '2026-01-08 12:05:00+00'
    )
  $$,
  'summary with matching sent_by and sent_at succeeds'
);
select throws_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content,
      generated_at,
      sent_by
    )
    values (
      '85000000-0000-0000-0000-000000000003',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000009',
      'Synthetic invalid sent_by-only summary.',
      '2026-01-09 12:00:00+00',
      '80000000-0000-0000-0000-000000000101'
    )
  $$,
  23514,
  'new row for relation "summaries" violates check constraint "summaries_sent_fields_match_check"',
  'summary with sent_by but no sent_at fails the matching-fields constraint'
);
select throws_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content,
      generated_at,
      sent_at
    )
    values (
      '85000000-0000-0000-0000-000000000004',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000009',
      'Synthetic invalid sent_at-only summary.',
      '2026-01-09 12:00:00+00',
      '2026-01-09 12:05:00+00'
    )
  $$,
  23514,
  'new row for relation "summaries" violates check constraint "summaries_sent_fields_match_check"',
  'summary with sent_at but no sent_by fails the matching-fields constraint'
);
select throws_ok(
  $$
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
      '85000000-0000-0000-0000-000000000005',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000009',
      'Synthetic invalid timestamp summary.',
      '2026-01-09 12:00:00+00',
      '80000000-0000-0000-0000-000000000101',
      '2026-01-09 11:59:00+00'
    )
  $$,
  23514,
  'new row for relation "summaries" violates check constraint "summaries_sent_at_not_before_generated_check"',
  'summary sent before generation fails the timestamp constraint'
);

select lives_ok(
  $$
    insert into public.visits (
      id,
      organization_id,
      patient_id,
      created_by,
      external_visit_id,
      visit_date
    )
    values (
      '83000000-0000-0000-0000-000000000012',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '80000000-0000-0000-0000-000000000101',
      'constraint-valid-creator',
      '2026-01-12'
    )
  $$,
  'visit with a valid created_by staff profile succeeds'
);
select throws_ok(
  $$
    insert into public.visits (
      id,
      organization_id,
      patient_id,
      created_by,
      external_visit_id,
      visit_date
    )
    values (
      '83000000-0000-0000-0000-000000000013',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '80000000-0000-0000-0000-000000000999',
      'constraint-invalid-creator',
      '2026-01-13'
    )
  $$,
  23503,
  'insert or update on table "visits" violates foreign key constraint "visits_created_by_fkey"',
  'visit with an unknown created_by fails the creator foreign key'
);
select throws_ok(
  $$
    insert into public.visits (
      id,
      organization_id,
      patient_id,
      external_visit_id,
      visit_date
    )
    values (
      '83000000-0000-0000-0000-000000000014',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      'constraint-missing-creator',
      '2026-01-14'
    )
  $$,
  23502,
  'null value in column "created_by" of relation "visits" violates not-null constraint',
  'visit without created_by fails the NOT NULL constraint'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"80000000-0000-0000-0000-000000000101","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$
    insert into public.messages (
      id,
      conversation_id,
      sender,
      content
    )
    values (
      '86000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000002',
      'staff',
      'Synthetic immutable message.'
    )
  $$,
  'authorized organization member can insert a message'
);
select throws_ok(
  $$
    update public.messages
    set content = 'Synthetic unauthorized update.'
    where id = '86000000-0000-0000-0000-000000000001'
  $$,
  42501,
  'permission denied for table messages',
  'authorized organization member cannot update a message'
);
select throws_ok(
  $$
    delete from public.messages
    where id = '86000000-0000-0000-0000-000000000001'
  $$,
  42501,
  'permission denied for table messages',
  'authorized organization member cannot delete a message'
);

reset role;
select set_config('request.jwt.claims', '', true);

select lives_ok(
  $$
    insert into public.conversations (
      id,
      organization_id,
      patient_id,
      visit_id
    )
    values (
      '84000000-0000-0000-0000-000000000003',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000003'
    )
  $$,
  'conversation matching organization, patient, and visit succeeds'
);
select throws_ok(
  $$
    insert into public.conversations (
      id,
      organization_id,
      patient_id,
      visit_id
    )
    values (
      '84000000-0000-0000-0000-000000000004',
      '81000000-0000-0000-0000-000000000002',
      '82000000-0000-0000-0000-000000000002',
      '83000000-0000-0000-0000-000000000004'
    )
  $$,
  23503,
  'insert or update on table "conversations" violates foreign key constraint "conversations_visit_fkey"',
  'cross-tenant conversation fails the composite visit foreign key'
);

select lives_ok(
  $$
    insert into public.visit_sources (
      id,
      organization_id,
      patient_id,
      visit_id,
      source_type,
      source_text
    )
    values (
      '87000000-0000-0000-0000-000000000001',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000005',
      'synthetic_note',
      'Synthetic source content.'
    )
  $$,
  'visit_source matching its visit succeeds'
);
select lives_ok(
  $$
    insert into public.document_chunks (
      id,
      organization_id,
      patient_id,
      visit_id,
      visit_source_id,
      content,
      chunk_index
    )
    values (
      '88000000-0000-0000-0000-000000000001',
      '81000000-0000-0000-0000-000000000001',
      '82000000-0000-0000-0000-000000000001',
      '83000000-0000-0000-0000-000000000005',
      '87000000-0000-0000-0000-000000000001',
      'Synthetic document chunk content.',
      0
    )
  $$,
  'document_chunk matching its visit_source succeeds'
);
select throws_ok(
  $$
    insert into public.visit_sources (
      id,
      organization_id,
      patient_id,
      visit_id,
      source_type,
      source_text
    )
    values (
      '87000000-0000-0000-0000-000000000002',
      '81000000-0000-0000-0000-000000000002',
      '82000000-0000-0000-0000-000000000002',
      '83000000-0000-0000-0000-000000000005',
      'synthetic_note',
      'Synthetic mismatched source content.'
    )
  $$,
  23503,
  'insert or update on table "visit_sources" violates foreign key constraint "visit_sources_visit_fkey"',
  'cross-tenant visit_source fails the composite visit foreign key'
);
select throws_ok(
  $$
    insert into public.document_chunks (
      id,
      organization_id,
      patient_id,
      visit_id,
      visit_source_id,
      content,
      chunk_index
    )
    values (
      '88000000-0000-0000-0000-000000000002',
      '81000000-0000-0000-0000-000000000002',
      '82000000-0000-0000-0000-000000000002',
      '83000000-0000-0000-0000-000000000006',
      '87000000-0000-0000-0000-000000000001',
      'Synthetic mismatched document chunk content.',
      1
    )
  $$,
  23503,
  'insert or update on table "document_chunks" violates foreign key constraint "document_chunks_visit_source_fkey"',
  'cross-tenant document_chunk fails the composite visit_source foreign key'
);

select * from finish();
rollback;

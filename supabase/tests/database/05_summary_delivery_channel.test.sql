begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(21);

select hasnt_column(
  'public',
  'organizations',
  'default_communication_channel',
  'organizations.default_communication_channel no longer exists'
);
select has_column(
  'public',
  'summaries',
  'delivery_channel',
  'summaries.delivery_channel exists'
);
select col_type_is(
  'public',
  'summaries',
  'delivery_channel',
  'text',
  'summaries.delivery_channel uses text'
);
select col_not_null(
  'public',
  'summaries',
  'delivery_channel',
  'summaries.delivery_channel is NOT NULL'
);
select is(
  (
    select column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'summaries'
      and column_name = 'delivery_channel'
  ),
  '''sms''::text',
  'summaries.delivery_channel defaults to sms'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.summaries'::regclass
      and constraint_record.conname = 'summaries_delivery_channel_check'
      and constraint_record.contype = 'c'
  ),
  'summaries_delivery_channel_check exists'
);
select has_column(
  'public',
  'patients',
  'communication_preference',
  'patients.communication_preference remains present'
);
select col_type_is(
  'public',
  'patients',
  'communication_preference',
  'text',
  'patients.communication_preference remains text'
);
select col_is_null(
  'public',
  'patients',
  'communication_preference',
  'Imported patients can omit an unverified communication preference'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.patients'::regclass
      and constraint_record.conname =
        'patients_communication_preference_check'
      and constraint_record.contype = 'c'
  ),
  'patients_communication_preference_check remains present'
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
    'a0000000-0000-0000-0000-000000000101',
    'authenticated',
    'authenticated',
    'delivery-member-a@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    'b0000000-0000-0000-0000-000000000201',
    'authenticated',
    'authenticated',
    'delivery-member-b@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  );

insert into public.organizations (id, name, organization_type)
values
  (
    'a1000000-0000-0000-0000-000000000001',
    'Synthetic Delivery Organization A',
    'clinic'
  ),
  (
    'b1000000-0000-0000-0000-000000000002',
    'Synthetic Delivery Organization B',
    'clinic'
  );

insert into public.staff_profiles (user_id, first_name, last_name)
values
  (
    'a0000000-0000-0000-0000-000000000101',
    'Synthetic',
    'DeliveryMemberA'
  ),
  (
    'b0000000-0000-0000-0000-000000000201',
    'Synthetic',
    'DeliveryMemberB'
  );

insert into public.organization_members (
  organization_id,
  user_id,
  membership_role
)
values
  (
    'a1000000-0000-0000-0000-000000000001',
    'a0000000-0000-0000-0000-000000000101',
    'member'
  ),
  (
    'b1000000-0000-0000-0000-000000000002',
    'b0000000-0000-0000-0000-000000000201',
    'member'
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
values
  (
    'a2000000-0000-0000-0000-000000000001',
    'a1000000-0000-0000-0000-000000000001',
    'Synthetic',
    'DeliveryPatientA',
    '1990-01-01',
    'delivery-patient-a@jaycare.test.invalid',
    'email'
  ),
  (
    'b2000000-0000-0000-0000-000000000002',
    'b1000000-0000-0000-0000-000000000002',
    'Synthetic',
    'DeliveryPatientB',
    '1991-01-01',
    'delivery-patient-b@jaycare.test.invalid',
    'email'
  );

select throws_ok(
  $$update public.patients set communication_preference = null
    where id = 'a2000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'Legacy patients still require a communication preference'
);

insert into public.visits (
  id,
  organization_id,
  patient_id,
  created_by,
  external_visit_id,
  visit_date
)
values
  (
    'a3000000-0000-0000-0000-000000000001',
    'a1000000-0000-0000-0000-000000000001',
    'a2000000-0000-0000-0000-000000000001',
    'a0000000-0000-0000-0000-000000000101',
    'delivery-default',
    '2026-02-01'
  ),
  (
    'a3000000-0000-0000-0000-000000000002',
    'a1000000-0000-0000-0000-000000000001',
    'a2000000-0000-0000-0000-000000000001',
    'a0000000-0000-0000-0000-000000000101',
    'delivery-sms',
    '2026-02-02'
  ),
  (
    'a3000000-0000-0000-0000-000000000003',
    'a1000000-0000-0000-0000-000000000001',
    'a2000000-0000-0000-0000-000000000001',
    'a0000000-0000-0000-0000-000000000101',
    'delivery-email',
    '2026-02-03'
  ),
  (
    'a3000000-0000-0000-0000-000000000004',
    'a1000000-0000-0000-0000-000000000001',
    'a2000000-0000-0000-0000-000000000001',
    'a0000000-0000-0000-0000-000000000101',
    'delivery-both',
    '2026-02-04'
  ),
  (
    'a3000000-0000-0000-0000-000000000005',
    'a1000000-0000-0000-0000-000000000001',
    'a2000000-0000-0000-0000-000000000001',
    'a0000000-0000-0000-0000-000000000101',
    'delivery-invalid',
    '2026-02-05'
  ),
  (
    'b3000000-0000-0000-0000-000000000006',
    'b1000000-0000-0000-0000-000000000002',
    'b2000000-0000-0000-0000-000000000002',
    'b0000000-0000-0000-0000-000000000201',
    'delivery-cross-tenant',
    '2026-02-06'
  );

select set_config(
  'request.jwt.claims',
  '{"sub":"a0000000-0000-0000-0000-000000000101","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content
    )
    values (
      'a4000000-0000-0000-0000-000000000001',
      'a1000000-0000-0000-0000-000000000001',
      'a2000000-0000-0000-0000-000000000001',
      'a3000000-0000-0000-0000-000000000001',
      'Synthetic summary using the default delivery channel.'
    )
  $$,
  'authorized staff can insert a summary without delivery_channel'
);
select is(
  (
    select delivery_channel
    from public.summaries
    where id = 'a4000000-0000-0000-0000-000000000001'
  ),
  'sms',
  'an omitted summary delivery_channel is stored as sms'
);
select lives_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content,
      delivery_channel
    )
    values (
      'a4000000-0000-0000-0000-000000000002',
      'a1000000-0000-0000-0000-000000000001',
      'a2000000-0000-0000-0000-000000000001',
      'a3000000-0000-0000-0000-000000000002',
      'Synthetic SMS summary.',
      'sms'
    )
  $$,
  'sms is an accepted summary delivery channel'
);
select lives_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content,
      delivery_channel
    )
    values (
      'a4000000-0000-0000-0000-000000000003',
      'a1000000-0000-0000-0000-000000000001',
      'a2000000-0000-0000-0000-000000000001',
      'a3000000-0000-0000-0000-000000000003',
      'Synthetic email summary.',
      'email'
    )
  $$,
  'email is an accepted summary delivery channel'
);
select lives_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content,
      delivery_channel
    )
    values (
      'a4000000-0000-0000-0000-000000000004',
      'a1000000-0000-0000-0000-000000000001',
      'a2000000-0000-0000-0000-000000000001',
      'a3000000-0000-0000-0000-000000000004',
      'Synthetic both-channel summary.',
      'both'
    )
  $$,
  'both is an accepted summary delivery channel'
);
select throws_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content,
      delivery_channel
    )
    values (
      'a4000000-0000-0000-0000-000000000005',
      'a1000000-0000-0000-0000-000000000001',
      'a2000000-0000-0000-0000-000000000001',
      'a3000000-0000-0000-0000-000000000005',
      'Synthetic invalid-channel summary.',
      'fax'
    )
  $$,
  23514,
  'new row for relation "summaries" violates check constraint "summaries_delivery_channel_check"',
  'an unsupported summary delivery channel is rejected'
);
select lives_ok(
  $$
    update public.summaries
    set delivery_channel = 'email'
    where id = 'a4000000-0000-0000-0000-000000000001'
  $$,
  'authorized organization staff can update summary delivery_channel'
);
select is(
  (
    select delivery_channel
    from public.summaries
    where id = 'a4000000-0000-0000-0000-000000000001'
  ),
  'email',
  'the authorized summary delivery_channel update is stored'
);
select throws_ok(
  $$
    insert into public.summaries (
      id,
      organization_id,
      patient_id,
      visit_id,
      content
    )
    values (
      'b4000000-0000-0000-0000-000000000006',
      'b1000000-0000-0000-0000-000000000002',
      'b2000000-0000-0000-0000-000000000002',
      'b3000000-0000-0000-0000-000000000006',
      'Synthetic cross-tenant summary.'
    )
  $$,
  42501,
  'new row violates row-level security policy for table "summaries"',
  'organization staff cannot insert a summary for another tenant'
);
select is(
  (
    select communication_preference
    from public.patients
    where id = 'a2000000-0000-0000-0000-000000000001'
  ),
  'email',
  'patient communication preference remains independent of summary delivery'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;

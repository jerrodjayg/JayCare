begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(33);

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
    '00000000-0000-0000-0000-000000000101',
    'authenticated',
    'authenticated',
    'admin-a@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000000102',
    'authenticated',
    'authenticated',
    'member-a@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000000201',
    'authenticated',
    'authenticated',
    'member-b@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000000301',
    'authenticated',
    'authenticated',
    'profile-only@jaycare.test.invalid',
    '',
    '2026-01-01 00:00:00+00',
    '{"provider":"email","providers":["email"]}',
    '{}',
    '2026-01-01 00:00:00+00',
    '2026-01-01 00:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000000401',
    'authenticated',
    'authenticated',
    'random-user@jaycare.test.invalid',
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
    '10000000-0000-0000-0000-000000000001',
    'Synthetic Organization A',
    'clinic',
    'email'
  ),
  (
    '10000000-0000-0000-0000-000000000002',
    'Synthetic Organization B',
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
    '00000000-0000-0000-0000-000000000101',
    'Synthetic',
    'AdminA',
    'Test Administrator'
  ),
  (
    '00000000-0000-0000-0000-000000000102',
    'Synthetic',
    'MemberA',
    'Test Member'
  ),
  (
    '00000000-0000-0000-0000-000000000201',
    'Synthetic',
    'MemberB',
    'Test Member'
  ),
  (
    '00000000-0000-0000-0000-000000000301',
    'Synthetic',
    'ProfileOnly',
    'Test Profile'
  );

insert into public.organization_members (
  organization_id,
  user_id,
  membership_role
)
values
  (
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000101',
    'admin'
  ),
  (
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000102',
    'member'
  ),
  (
    '10000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000201',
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
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'synthetic-patient-a',
    'Synthetic',
    'PatientA',
    '1990-01-01',
    'patient-a@jaycare.test.invalid',
    'email'
  ),
  (
    '20000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000002',
    'synthetic-patient-b',
    'Synthetic',
    'PatientB',
    '1991-01-01',
    'patient-b@jaycare.test.invalid',
    'email'
  ),
  (
    '20000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000001',
    'synthetic-patient-a-update',
    'Synthetic',
    'PatientAUpdate',
    '1992-01-01',
    'patient-a-update@jaycare.test.invalid',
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
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000102',
    'synthetic-visit-a',
    '2026-01-01',
    'Synthetic Visit A'
  ),
  (
    '30000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000201',
    'synthetic-visit-b',
    '2026-01-02',
    'Synthetic Visit B'
  );

insert into public.summaries (
  id,
  organization_id,
  patient_id,
  visit_id,
  content
)
values
  (
    '40000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    'Synthetic summary for Organization A.'
  ),
  (
    '40000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000002',
    '30000000-0000-0000-0000-000000000002',
    'Synthetic summary for Organization B.'
  );

insert into public.conversations (
  id,
  organization_id,
  patient_id,
  visit_id
)
values
  (
    '50000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001'
  ),
  (
    '50000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000002',
    '30000000-0000-0000-0000-000000000002'
  );

insert into public.organization_invites (
  id,
  organization_id,
  invited_email,
  membership_role,
  token_hash,
  invited_by,
  created_at,
  expires_at
)
values (
  '60000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'existing-invite@jaycare.test.invalid',
  'member',
  'synthetic-existing-invite-token',
  '00000000-0000-0000-0000-000000000101',
  '2026-01-01 00:00:00+00',
  '2027-01-01 00:00:00+00'
);

insert into public.patient_access (
  id,
  organization_id,
  patient_id,
  visit_id,
  token_hash
)
values (
  '70000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000001',
  'synthetic-patient-access-token'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000401","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (select count(*) from public.organizations),
  0::bigint,
  'random authenticated user cannot read organizations'
);
select is(
  (select count(*) from public.patients),
  0::bigint,
  'random authenticated user cannot read patients'
);
select is(
  (select count(*) from public.visits),
  0::bigint,
  'random authenticated user cannot read visits'
);
select is(
  (select count(*) from public.summaries),
  0::bigint,
  'random authenticated user cannot read summaries'
);
select is(
  (select count(*) from public.conversations),
  0::bigint,
  'random authenticated user cannot read conversations'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000301","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.staff_profiles
    where user_id = '00000000-0000-0000-0000-000000000301'
  ),
  1::bigint,
  'staff-profile-only user can read their own staff profile'
);
select is(
  (select count(*) from public.organizations),
  0::bigint,
  'staff-profile-only user cannot read organizations'
);
select is(
  (select count(*) from public.patients),
  0::bigint,
  'staff-profile-only user cannot read patients'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.organizations
    where id = '10000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'Organization A member can read Organization A'
);
select is(
  (
    select count(*)
    from public.organizations
    where id = '10000000-0000-0000-0000-000000000002'
  ),
  0::bigint,
  'Organization A member cannot read Organization B'
);
select is(
  (
    select count(*)
    from public.patients
    where id = '20000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'Organization A member can read Organization A patient'
);
select is(
  (
    select count(*)
    from public.patients
    where id = '20000000-0000-0000-0000-000000000002'
  ),
  0::bigint,
  'Organization A member cannot read Organization B patient'
);
select is(
  (
    select count(*)
    from public.visits
    where id = '30000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'Organization A member can read Organization A visit'
);
select is(
  (
    select count(*)
    from public.visits
    where id = '30000000-0000-0000-0000-000000000002'
  ),
  0::bigint,
  'Organization A member cannot read Organization B visit'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000201","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.organizations
    where id = '10000000-0000-0000-0000-000000000002'
  ),
  1::bigint,
  'Organization B member can read Organization B'
);
select is(
  (
    select count(*)
    from public.organizations
    where id = '10000000-0000-0000-0000-000000000001'
  ),
  0::bigint,
  'Organization B member cannot read Organization A'
);
select is(
  (
    select count(*)
    from public.patients
    where id = '20000000-0000-0000-0000-000000000002'
  ),
  1::bigint,
  'Organization B member can read Organization B patient'
);
select is(
  (
    select count(*)
    from public.patients
    where id = '20000000-0000-0000-0000-000000000001'
  ),
  0::bigint,
  'Organization B member cannot read Organization A patient'
);
select is(
  (
    select count(*)
    from public.visits
    where id = '30000000-0000-0000-0000-000000000002'
  ),
  1::bigint,
  'Organization B member can read Organization B visit'
);
select is(
  (
    select count(*)
    from public.visits
    where id = '30000000-0000-0000-0000-000000000001'
  ),
  0::bigint,
  'Organization B member cannot read Organization A visit'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$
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
      '20000000-0000-0000-0000-000000000004',
      '10000000-0000-0000-0000-000000000002',
      'Synthetic',
      'CrossTenantPatient',
      '1993-01-01',
      'cross-tenant-patient@jaycare.test.invalid',
      'email'
    )
  $$,
  42501,
  'new row violates row-level security policy for table "patients"',
  'Organization A member cannot insert an Organization B patient'
);
select throws_ok(
  $$
    insert into public.visits (
      id,
      organization_id,
      patient_id,
      created_by,
      visit_date
    )
    values (
      '30000000-0000-0000-0000-000000000003',
      '10000000-0000-0000-0000-000000000002',
      '20000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000102',
      '2026-01-03'
    )
  $$,
  42501,
  'new row violates row-level security policy for table "visits"',
  'Organization A member cannot insert an Organization B visit'
);
select throws_ok(
  $$
    update public.patients
    set organization_id = '10000000-0000-0000-0000-000000000002'
    where id = '20000000-0000-0000-0000-000000000003'
  $$,
  42501,
  'new row violates row-level security policy for table "patients"',
  'Organization A member cannot move a patient to Organization B'
);

select is(
  (select count(*) from public.organization_invites),
  0::bigint,
  'Organization A regular member cannot read organization invites'
);
select throws_ok(
  $$
    insert into public.organization_invites (
      id,
      organization_id,
      invited_email,
      membership_role,
      token_hash,
      invited_by,
      created_at,
      expires_at
    )
    values (
      '60000000-0000-0000-0000-000000000002',
      '10000000-0000-0000-0000-000000000001',
      'member-created-invite@jaycare.test.invalid',
      'member',
      'synthetic-member-created-token',
      '00000000-0000-0000-0000-000000000102',
      '2026-01-01 00:00:00+00',
      '2027-01-01 00:00:00+00'
    )
  $$,
  42501,
  'new row violates row-level security policy for table "organization_invites"',
  'Organization A regular member cannot create organization invites'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (
    select count(*)
    from public.organization_invites
    where organization_id = '10000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'Organization A admin can read Organization A invites'
);
select lives_ok(
  $$
    insert into public.organization_invites (
      id,
      organization_id,
      invited_email,
      membership_role,
      token_hash,
      invited_by,
      created_at,
      expires_at
    )
    values (
      '60000000-0000-0000-0000-000000000003',
      '10000000-0000-0000-0000-000000000001',
      'admin-created-invite@jaycare.test.invalid',
      'member',
      'synthetic-admin-created-token',
      '00000000-0000-0000-0000-000000000101',
      '2026-01-01 00:00:00+00',
      '2027-01-01 00:00:00+00'
    )
  $$,
  'Organization A admin can create an Organization A invite as themselves'
);
select throws_ok(
  $$
    insert into public.organization_invites (
      id,
      organization_id,
      invited_email,
      membership_role,
      token_hash,
      invited_by,
      created_at,
      expires_at
    )
    values (
      '60000000-0000-0000-0000-000000000004',
      '10000000-0000-0000-0000-000000000002',
      'cross-organization-invite@jaycare.test.invalid',
      'member',
      'synthetic-cross-organization-token',
      '00000000-0000-0000-0000-000000000101',
      '2026-01-01 00:00:00+00',
      '2027-01-01 00:00:00+00'
    )
  $$,
  42501,
  'new row violates row-level security policy for table "organization_invites"',
  'Organization A admin cannot create an Organization B invite'
);
select throws_ok(
  $$
    insert into public.organization_invites (
      id,
      organization_id,
      invited_email,
      membership_role,
      token_hash,
      invited_by,
      created_at,
      expires_at
    )
    values (
      '60000000-0000-0000-0000-000000000005',
      '10000000-0000-0000-0000-000000000001',
      'false-inviter@jaycare.test.invalid',
      'member',
      'synthetic-false-inviter-token',
      '00000000-0000-0000-0000-000000000102',
      '2026-01-01 00:00:00+00',
      '2027-01-01 00:00:00+00'
    )
  $$,
  42501,
  'new row violates row-level security policy for table "organization_invites"',
  'Organization A admin cannot name another user as invited_by'
);

select throws_ok(
  $$select * from public.patient_access$$,
  42501,
  'permission denied for table patient_access',
  'authenticated users cannot directly select patient_access'
);
select throws_ok(
  $$
    insert into public.patient_access (
      id,
      organization_id,
      patient_id,
      visit_id,
      token_hash
    )
    values (
      '70000000-0000-0000-0000-000000000002',
      '10000000-0000-0000-0000-000000000001',
      '20000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000001',
      'synthetic-direct-insert-token'
    )
  $$,
  42501,
  'permission denied for table patient_access',
  'authenticated users cannot directly insert patient_access'
);
select throws_ok(
  $$
    update public.patient_access
    set token_hash = 'synthetic-direct-update-token'
    where id = '70000000-0000-0000-0000-000000000001'
  $$,
  42501,
  'permission denied for table patient_access',
  'authenticated users cannot directly update patient_access'
);
select throws_ok(
  $$
    delete from public.patient_access
    where id = '70000000-0000-0000-0000-000000000001'
  $$,
  42501,
  'permission denied for table patient_access',
  'authenticated users cannot directly delete patient_access'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;

-- Synthetic RAG development fixtures. Loaded by `supabase db reset`.
--
-- ALL DATA HERE IS FABRICATED. No real patient, provider, phone number, or
-- clinical record appears in this file, and none ever should. Phone numbers use
-- the reserved 555-01xx fictional range and every email uses the .invalid TLD.
--
-- The fixture is deliberately shaped to make isolation failures visible rather
-- than theoretical:
--   * Organization A holds the visit under test.
--   * The same patient has a SECOND visit with a different medication, so a
--     retrieval bug that ignores visit_id produces a wrong, checkable answer.
--   * Organization B holds an unrelated patient, so a bug that ignores
--     organization_id produces a wrong, checkable answer.
--   * One organization document is intentionally left UNAPPROVED, so the
--     approval gate can be proven by a question only it could answer.
--
-- Seeds run as the database owner, which is how fixtures get created without
-- weakening RLS. Application code never gets this privilege: the RAG scripts
-- sign in as the seeded staff user below and go through RLS like any client.

-- This file creates two CONFIRMED org-admin accounts with a password that is
-- committed to Git. That is acceptable for a throwaway local database and
-- unacceptable anywhere else, and `supabase db reset --linked` would happily
-- apply it to a hosted project. Refuse to run unless this is a local instance.
--
-- Identified by the JWT secret rather than by network address. The Supabase CLI
-- ships this exact secret in every local stack; it is published in the CLI
-- documentation and is identical on every developer machine, which is precisely
-- what makes it a safe fingerprint and a catastrophic production secret. A
-- hosted project has its own unique value, so the comparison fails there.
--
-- An address check was tried first and was simply wrong: the local database
-- answers on a Docker bridge address (172.18.0.2), not loopback, so it rejected
-- the one stack it existed to allow. If a future CLI stops setting this GUC the
-- comparison fails closed and seeding stops with the message below, which is the
-- correct direction to fail in.
--
-- The transaction is what makes the guard binding, and it is not optional. A
-- raised exception only stops the *statement*; it does not stop the *file*.
-- `psql -f seed.sql` without ON_ERROR_STOP prints the error and carries on to
-- create the accounts anyway, which is the exact disaster this guard exists to
-- prevent and the most likely way someone loads fixtures into a database that
-- is not the CLI stack. Inside a transaction the failed guard poisons it, every
-- statement below dies with 25P02, and `commit` degrades to a rollback. That
-- holds no matter which client runs the file or which flags it was given.
begin;

do $guard$
declare
  local_development_jwt_secret constant text :=
    'super-secret-jwt-token-with-at-least-32-characters-long';
begin
  if coalesce(current_setting('app.settings.jwt_secret', true), '')
     <> local_development_jwt_secret
  then
    raise exception
      'supabase/seed.sql creates fixture login accounts and must only run against a local database'
      using hint =
        'Refusing to seed: this is not the Supabase CLI local development stack.';
  end if;
end;
$guard$;

create extension if not exists pgcrypto with schema extensions;

-- Password for both seeded staff users. Local development only.
--
-- GoTrue needs an auth.users row AND a matching auth.identities row before
-- email/password sign-in works. The four empty-string token columns are not
-- optional: they are nullable with no database default, but GoTrue maps them to
-- non-nullable Go strings, so leaving them NULL makes the token endpoint fail
-- with "converting NULL to string is unsupported" and sign-in returns 500.
insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change,
  email_change_token_new,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    '33333333-3333-4333-8333-333333333333',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'rag-staff-a@jaycare.test.invalid',
    extensions.crypt('jaycare-local-dev', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}',
    '{}',
    now(),
    now()
  ),
  (
    '44444444-4444-4444-8444-444444444444',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'rag-staff-b@jaycare.test.invalid',
    extensions.crypt('jaycare-local-dev', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}',
    '{}',
    now(),
    now()
  );

insert into auth.identities (
  id,
  user_id,
  identity_data,
  provider,
  provider_id,
  last_sign_in_at,
  created_at,
  updated_at
)
values
  (
    gen_random_uuid(),
    '33333333-3333-4333-8333-333333333333',
    jsonb_build_object(
      'sub', '33333333-3333-4333-8333-333333333333',
      'email', 'rag-staff-a@jaycare.test.invalid',
      'email_verified', true
    ),
    'email',
    '33333333-3333-4333-8333-333333333333',
    now(),
    now(),
    now()
  ),
  (
    gen_random_uuid(),
    '44444444-4444-4444-8444-444444444444',
    jsonb_build_object(
      'sub', '44444444-4444-4444-8444-444444444444',
      'email', 'rag-staff-b@jaycare.test.invalid',
      'email_verified', true
    ),
    'email',
    '44444444-4444-4444-8444-444444444444',
    now(),
    now(),
    now()
  );

insert into public.staff_profiles (user_id, first_name, last_name)
values
  ('33333333-3333-4333-8333-333333333333', 'Dana', 'Whitfield'),
  ('44444444-4444-4444-8444-444444444444', 'Sam', 'Okafor');

insert into public.organizations (
  id,
  name,
  organization_type,
  company_phone,
  address_line_1,
  city,
  state,
  postal_code,
  country
)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'Northside Family Clinic',
    'clinic',
    '555-0142',
    '4120 Example Parkway',
    'Springfield',
    'IL',
    '62704',
    'USA'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Lakeview Urgent Care',
    'urgent_care',
    '555-0177',
    '88 Fictional Avenue',
    'Springfield',
    'IL',
    '62711',
    'USA'
  );

insert into public.organization_members (organization_id, user_id, membership_role)
values
  (
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
    'admin'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    '44444444-4444-4444-8444-444444444444',
    'admin'
  );

insert into public.patients (
  id,
  organization_id,
  external_patient_id,
  first_name,
  last_name,
  date_of_birth,
  phone_number,
  email,
  preferred_language,
  communication_preference
)
values
  (
    '55555555-5555-4555-8555-555555555555',
    '11111111-1111-4111-8111-111111111111',
    'SYNTH-A-001',
    'Jamie',
    'Rivera',
    '1985-04-17',
    '555-0163',
    'jamie.rivera@jaycare.test.invalid',
    'en',
    'sms'
  ),
  (
    '88888888-8888-4888-8888-888888888888',
    '22222222-2222-4222-8222-222222222222',
    'SYNTH-B-001',
    'Casey',
    'Morgan',
    '1979-11-02',
    '555-0188',
    'casey.morgan@jaycare.test.invalid',
    'en',
    'sms'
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
  -- The visit under test.
  (
    '66666666-6666-4666-8666-666666666666',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    '33333333-3333-4333-8333-333333333333',
    'SYNTH-VISIT-A1',
    '2026-08-03',
    'Sore throat and fever'
  ),
  -- Same patient, DIFFERENT visit. Its medication must never surface when
  -- answering questions about the visit above.
  (
    '77777777-7777-4777-8777-777777777777',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    '33333333-3333-4333-8333-333333333333',
    'SYNTH-VISIT-A2',
    '2026-05-12',
    'Blood pressure follow-up'
  ),
  -- Different organization entirely.
  (
    '99999999-9999-4999-8999-999999999999',
    '22222222-2222-4222-8222-222222222222',
    '88888888-8888-4888-8888-888888888888',
    '44444444-4444-4444-8444-444444444444',
    'SYNTH-VISIT-B1',
    '2026-07-21',
    'Ankle sprain'
  );

insert into public.visit_sources (
  id,
  organization_id,
  patient_id,
  visit_id,
  source_type,
  source_text
)
values
  (
    'a0000001-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    '66666666-6666-4666-8666-666666666666',
    'discharge_instructions',
    'DISCHARGE INSTRUCTIONS

Medication
You have been prescribed amoxicillin 500 mg. Take one capsule by mouth every 8 hours, with food, for 10 days. Finish the entire course even if you start feeling better after a few days. If you miss a dose, take it as soon as you remember unless it is almost time for the next dose. Do not double up on doses.

Activity
Rest at home for the next 2 days. Do not lift anything heavier than 10 pounds for 1 week. You may return to work or school once you have been fever free for 24 hours without using fever reducing medication.

Fluids and comfort
Drink at least 8 glasses of water each day. Warm salt water gargles three times a day may ease throat discomfort. A cool mist humidifier at night can also help.

When to seek urgent care
Call the clinic or seek urgent care if you develop difficulty breathing, cannot swallow liquids, have a fever above 103 degrees Fahrenheit, develop a rash, or if your symptoms have not improved after 3 days on the antibiotic.'
  ),
  (
    'a0000002-0000-4000-8000-000000000002',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    '66666666-6666-4666-8666-666666666666',
    'visit_note',
    'VISIT NOTE

Reason for visit
Patient reports a sore throat that began 3 days ago, along with a fever measured at home of 101.2 degrees Fahrenheit, pain when swallowing, and tiredness. Patient denies cough, shortness of breath, and ear pain.

Examination
Throat appears red with swelling on both sides. Tender lymph nodes in the neck. Temperature in clinic was 100.8 degrees Fahrenheit. Lungs clear. Rapid strep test was positive.

Plan
Start amoxicillin as prescribed. Rest and fluids discussed with the patient. Warning signs reviewed in detail.

Follow-up
Return to the clinic in 2 weeks for a recheck appointment. The patient should call sooner if symptoms worsen or do not improve within 3 days.'
  ),
  -- Belongs to the patient's OTHER visit. Never valid context for visit A1.
  (
    'a0000003-0000-4000-8000-000000000003',
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    '77777777-7777-4777-8777-777777777777',
    'discharge_instructions',
    'DISCHARGE INSTRUCTIONS

Medication
Continue lisinopril 10 mg by mouth once daily in the morning for blood pressure control. Do not stop this medication without speaking to your care team first.

Monitoring
Check your blood pressure at home twice a week and write down the readings. Bring the log to your next appointment.

Follow-up
Return in 6 months for a blood pressure recheck.'
  ),
  -- Belongs to a DIFFERENT organization. Never valid context for organization A.
  (
    'a0000004-0000-4000-8000-000000000004',
    '22222222-2222-4222-8222-222222222222',
    '88888888-8888-4888-8888-888888888888',
    '99999999-9999-4999-8999-999999999999',
    'discharge_instructions',
    'DISCHARGE INSTRUCTIONS

Medication
Take metformin 850 mg by mouth twice daily with meals.

Injury care
Apply ice to the right ankle for 20 minutes every 2 hours while awake for the next 48 hours. Keep the ankle elevated above heart level when sitting. Use the provided air splint when walking.

Follow-up
Return to urgent care in 10 days if swelling has not improved.'
  );

insert into public.summaries (
  organization_id,
  patient_id,
  visit_id,
  content,
  delivery_channel
)
values
  (
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    '66666666-6666-4666-8666-666666666666',
    'Your visit on August 3, 2026

You came in because of a sore throat, a fever, and pain when swallowing that started about three days earlier. We examined your throat and neck and ran a rapid strep test, which came back positive. That means the sore throat is caused by a bacterial infection called strep throat.

We prescribed an antibiotic called amoxicillin to treat the infection. It is important to take every dose and to finish the whole course, even once you feel better, so the infection clears completely.

Rest and fluids will help you recover. Most people start feeling noticeably better within two to three days of starting the antibiotic.

We would like to see you again in about two weeks to make sure everything has cleared up. Please reach out sooner if you feel worse instead of better.',
    'sms'
  );

insert into public.organization_sources (
  id,
  organization_id,
  uploaded_by,
  source_type,
  title,
  source_text,
  approved_at,
  approved_by
)
values
  (
    'b0000001-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
    'contact_information',
    'Contacting Northside Family Clinic',
    'CONTACTING THE CLINIC

Front desk
Call 555-0142 during office hours to reach the front desk. Office hours are Monday through Friday, 8:00 AM to 5:00 PM, and Saturday 9:00 AM to 1:00 PM. The clinic is closed on Sundays and public holidays.

Appointments
To schedule, reschedule, or cancel an appointment, call the front desk at 555-0142. We ask that you give at least 24 hours notice when cancelling or rescheduling so we can offer the slot to another patient. A fee may apply for appointments missed without notice.

After hours
For medical questions outside office hours, call the after hours nurse line at 555-0199. A nurse answers this line 24 hours a day. For a medical emergency, call 911 or go to the nearest emergency department instead.

Prescription refills
Refill requests are handled through your pharmacy. Ask your pharmacy to send the request to us and allow two business days for processing.',
    now(),
    '33333333-3333-4333-8333-333333333333'
  ),
  (
    'b0000002-0000-4000-8000-000000000002',
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
    'patient_education',
    'Taking antibiotics safely',
    'TAKING ANTIBIOTICS SAFELY

Finish the full course
Always finish the entire course of antibiotics your care team prescribed, even if you feel better partway through. Stopping early can let the infection return and can make bacteria harder to treat next time.

Stomach upset
Some antibiotics can cause mild nausea or loose stools. Taking the dose with food often helps unless your care team told you to take it on an empty stomach.

Allergic reactions
Stop the medication and seek medical care straight away if you develop a rash, itching, swelling of the face or throat, or difficulty breathing.

Storage
Store antibiotics at room temperature away from direct sunlight unless the label says to refrigerate. Do not share antibiotics with anyone else and do not save leftover doses for later.',
    now(),
    '33333333-3333-4333-8333-333333333333'
  ),
  -- INTENTIONALLY UNAPPROVED. A question that only this document answers must be
  -- refused, which is what proves the approval gate is doing something.
  (
    'b0000003-0000-4000-8000-000000000003',
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
    'facility_information',
    'Parking and building access (draft, not approved)',
    'PARKING AND BUILDING ACCESS

Parking
Patient parking is available in the blue level 2 garage on the north side of the building. Bring your ticket to the front desk for validation. Street parking on Example Parkway is metered and limited to 90 minutes.

Building access
The main entrance is on the east side of the building and is open during office hours. After hours, use the intercom at the north entrance.',
    null,
    null
  ),
  -- Belongs to a different organization.
  (
    'b0000004-0000-4000-8000-000000000004',
    '22222222-2222-4222-8222-222222222222',
    '44444444-4444-4444-8444-444444444444',
    'contact_information',
    'Contacting Lakeview Urgent Care',
    'CONTACTING LAKEVIEW URGENT CARE

Front desk
Call 555-0177 to reach the front desk. Lakeview Urgent Care is open every day from 8:00 AM to 8:00 PM, including weekends and public holidays.

Walk-ins
Lakeview Urgent Care accepts walk-in patients and does not require an appointment. Wait times are longest on weekend mornings.',
    now(),
    '44444444-4444-4444-8444-444444444444'
  );

commit;

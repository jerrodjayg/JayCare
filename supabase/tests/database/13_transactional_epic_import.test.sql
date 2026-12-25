begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);
select ok(not has_function_privilege('authenticated',
  'public.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)', 'execute'), 'No legacy downgrade');
select ok(not has_function_privilege('authenticated',
  'private.import_epic_artifact_v2(uuid,jsonb,text)', 'execute'), 'No direct identity resolution');
select ok(not has_table_privilege('authenticated','private.import_occurrences','select'), 'Private ledger');
select ok(not has_table_privilege('authenticated','private.import_key_policy','update'), 'Private key policy');
select ok(has_function_privilege('authenticated',
  'public.import_epic_artifact_v2(text,text,text,text)', 'execute'), 'Signed-in import entry point');
select ok(not has_function_privilege('anon',
  'public.import_epic_artifact_v2(text,text,text,text)', 'execute'), 'Anonymous role denied');
select ok(not has_function_privilege('service_role',
  'public.import_epic_artifact_v2(text,text,text,text)', 'execute'), 'Service role cannot stand in for user');
select ok(not has_table_privilege('service_role','public.visit_artifacts','insert'), 'Removed privileged insert path');
select ok(not has_table_privilege('authenticated','public.visit_artifacts','insert'), 'No direct browser insert');
select ok(not has_table_privilege('authenticated','vault.decrypted_secrets','select'), 'Users cannot read verification keys');
select ok(not has_table_privilege('anon','vault.decrypted_secrets','select'), 'Anonymous clients cannot read keys');
select ok(not has_schema_privilege('authenticated','vault','usage'), 'Browser cannot use Vault provisioning functions');
select ok(not has_function_privilege('authenticated',
  'private.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)', 'execute'), 'Input limits cannot be bypassed by invoking the private verifier');
select ok(exists(select 1 from pg_constraint where conrelid='public.visit_artifacts'::regclass
  and conname='visit_artifacts_connection_org_fk' and convalidated), 'Tenant relationship validated for legacy rows');
set local role authenticated;
select throws_ok($$select public.import_epic_artifact_v2(null,null,null,null)$$,
  'P0001','Import unavailable','Missing authenticated context fails closed');
select * from finish();
rollback;

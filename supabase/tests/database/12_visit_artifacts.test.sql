begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(16);
insert into auth.users(id) values ('af000000-0000-0000-0000-000000000001'),('af000000-0000-0000-0000-000000000002');
insert into public.staff_profiles(user_id,first_name,last_name) values
('af000000-0000-0000-0000-000000000001','Synthetic','One'),('af000000-0000-0000-0000-000000000002','Synthetic','Two');
insert into public.organizations(id,name,organization_type)
values ('af000000-0000-0000-0000-000000000003','Artifact test','clinic');
insert into public.organization_members(organization_id,user_id,membership_role) values
('af000000-0000-0000-0000-000000000003','af000000-0000-0000-0000-000000000001','member'),
('af000000-0000-0000-0000-000000000003','af000000-0000-0000-0000-000000000002','member');
insert into public.ehr_app_registrations(id,vendor,environment,client_id,created_by)
values ('af000000-0000-0000-0000-000000000004','epic','sandbox','synthetic-client','af000000-0000-0000-0000-000000000001');
insert into public.ehr_connections(id,organization_id,app_registration_id,display_name,fhir_base_url,status,created_by,approved_by,approved_at)
values ('af000000-0000-0000-0000-000000000005','af000000-0000-0000-0000-000000000003','af000000-0000-0000-0000-000000000004','Synthetic sandbox',
'https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4','active','af000000-0000-0000-0000-000000000001','af000000-0000-0000-0000-000000000001',now());
insert into public.visit_artifacts(id,organization_id,connection_id,owner_id,import_key,encrypted_snapshot)
values ('af000000-0000-0000-0000-000000000006','af000000-0000-0000-0000-000000000003','af000000-0000-0000-0000-000000000005','af000000-0000-0000-0000-000000000001','synthetic-key','synthetic-ciphertext');
select ok(not has_table_privilege('anon','public.visit_artifacts','SELECT'),'Anonymous users cannot read artifacts');
select ok(not has_table_privilege('authenticated','public.visit_artifacts','INSERT'),'Browser cannot forge imported artifacts');
select ok(not has_table_privilege('authenticated','public.visit_artifacts','UPDATE'),'Browser cannot bypass summary validation');
select ok(not has_function_privilege('authenticated','public.save_artifact_summary(uuid,uuid,integer,text,boolean)','EXECUTE'),'Browser cannot forge ciphertext approvals');
set local role authenticated;
select set_config('request.jwt.claim.sub','af000000-0000-0000-0000-000000000001',true);
select is((select count(*) from public.visit_artifacts),1::bigint,'Owner can read');
select is(public.authorized_epic_connection('af000000-0000-0000-0000-000000000005','synthetic-client','https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4'),
'af000000-0000-0000-0000-000000000003'::uuid,'Matching connection authorized');
select is(public.authorized_epic_connection('af000000-0000-0000-0000-000000000005','wrong-client','https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4'),null::uuid,'Wrong app denied');
select set_config('request.jwt.claim.sub','af000000-0000-0000-0000-000000000002',true);
select is((select count(*) from public.visit_artifacts),0::bigint,'Same-organization coworker cannot read private artifact');
reset role;
set local role service_role;
select is(public.save_artifact_summary('af000000-0000-0000-0000-000000000006','af000000-0000-0000-0000-000000000001',0,'synthetic-summary',true),1,'Approval saves revision');
select throws_ok($$select public.save_artifact_summary('af000000-0000-0000-0000-000000000006','af000000-0000-0000-0000-000000000001',0,'synthetic-summary',true)$$,'P0001','Revision conflict','Stale draft cannot overwrite');
select throws_ok($$select public.save_artifact_summary('af000000-0000-0000-0000-000000000006','af000000-0000-0000-0000-000000000001',null,'synthetic-summary',true)$$,'P0001','Revision conflict','NULL revision rejected');
select is(public.save_artifact_summary('af000000-0000-0000-0000-000000000006','af000000-0000-0000-0000-000000000001',1,'synthetic-edit',false),2,'Edit saves next revision');
reset role;
select is((select approved_at from public.visit_artifacts where id = 'af000000-0000-0000-0000-000000000006'),null::timestamptz,'Editing clears approval');
select is((select count(*) from public.artifact_summary_history where artifact_id = 'af000000-0000-0000-0000-000000000006'),2::bigint,'Both revisions retained');
update public.ehr_app_registrations set disabled_at = now() where id = 'af000000-0000-0000-0000-000000000004';
set local role authenticated;
select set_config('request.jwt.claim.sub','af000000-0000-0000-0000-000000000001',true);
select is((select count(*) from public.visit_artifacts),0::bigint,'Registration revocation blocks reads');
select is(public.authorized_epic_connection('af000000-0000-0000-0000-000000000005','synthetic-client','https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4'),null::uuid,'Registration revocation blocks launch');
reset role;
select * from finish();
rollback;

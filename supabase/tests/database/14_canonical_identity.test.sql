begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- Readable labels for synthetic keys. Everything, including the fixtures, rolls back.
create function pg_temp.fixture(label text) returns uuid language sql immutable as $$
  select md5('jaycare-3a-test-' || label)::uuid
$$;
insert into auth.users(id) values (pg_temp.fixture('owner')), (pg_temp.fixture('admin'));
insert into public.staff_profiles(user_id,first_name,last_name)
select pg_temp.fixture(label), 'Synthetic', label from (values ('owner'), ('admin')) role_names(label);
insert into public.organizations(id,name,organization_type)
select pg_temp.fixture(label), label, 'clinic' from (values ('org'), ('other')) clinics(label);
insert into public.organization_members(organization_id,user_id,membership_role) values
  (pg_temp.fixture('org'),pg_temp.fixture('owner'),'member'),
  (pg_temp.fixture('org'),pg_temp.fixture('admin'),'admin');
insert into public.ehr_app_registrations(id,vendor,environment,client_id,created_by)
values (pg_temp.fixture('app'),'epic','sandbox','synthetic-3a',pg_temp.fixture('owner'));
insert into public.ehr_connections(id,organization_id,app_registration_id,display_name,fhir_base_url,status,created_by,approved_by,approved_at)
select pg_temp.fixture(src), pg_temp.fixture(org), pg_temp.fixture('app'), src, 'https://example.invalid/' || src,
  'active',pg_temp.fixture('owner'),pg_temp.fixture('owner'),now()
from (values ('one','org'),('two','org'),('foreign','other')) sources(src,org);

insert into public.patients(id,organization_id,is_imported,encrypted_demographics,encryption_key_version)
select pg_temp.fixture(label),pg_temp.fixture(org),true,'synthetic-envelope',1
from (values ('p','org'),('q','org'),('r','other')) people(label,org);
insert into public.visits(id,organization_id,patient_id,is_imported,created_by)
select pg_temp.fixture(visit),pg_temp.fixture('org'),pg_temp.fixture(patient),true,pg_temp.fixture('owner')
from (values ('v','p'),('w','q')) encounters(visit,patient);
select throws_ok($$insert into public.patients(organization_id,is_imported,first_name,encrypted_demographics,encryption_key_version)
  values(pg_temp.fixture('org'),true,'synthetic','synthetic-envelope',1)$$,'23514',null,'Imported demographics cannot mix with plaintext');
select throws_ok($$insert into public.patients(organization_id,is_imported)
  values(pg_temp.fixture('org'),true)$$,'23514',null,'An imported identity needs an envelope');
select throws_ok($$update public.patients set communication_preference='sms' where id=pg_temp.fixture('p')$$,
  '23514',null,'An import cannot assign a messaging preference');
select throws_ok($$insert into public.patients(organization_id)
  values(pg_temp.fixture('org'))$$,'23514',null,'Legacy demographics are still mandatory');
select throws_ok($$insert into public.visits(organization_id,patient_id,created_by,visit_date)
  values(pg_temp.fixture('org'),pg_temp.fixture('p'),pg_temp.fixture('owner'),current_date)$$,
  '23503',null,'A legacy visit cannot expose an imported patient');

insert into private.patient_ehr_identities(id,organization_id,connection_id,source_fhir_base_url,patient_id,lookup_key_version,external_id_hmac)
select pg_temp.fixture(mapping),pg_temp.fixture(org),pg_temp.fixture(src),'https://example.invalid/' || src,
  pg_temp.fixture(patient),1,digest(external_key,'sha256')
from (values ('mp','org','one','p','same'),('mq','org','one','q','different'),
             ('mp2','org','two','p','same'),('mr','other','foreign','r','same')) m(mapping,org,src,patient,external_key);
select is((select count(*) from private.patient_ehr_identities where external_id_hmac=digest('same','sha256')),3::bigint,
  'Identical lookup bytes in independent namespaces are independent');
select throws_ok($$update private.patient_ehr_identities set external_id_hmac=digest('same','sha256')
  where id=pg_temp.fixture('mq')$$,'23505',null,'Patient identity unique in one source');
select throws_ok($$update private.patient_ehr_identities set connection_id=pg_temp.fixture('foreign')
  where id=pg_temp.fixture('mp')$$,'23503',null,'Connection must belong to the organization');
select throws_ok($$update private.patient_ehr_identities set patient_id=pg_temp.fixture('r')
  where id=pg_temp.fixture('mp')$$,'23503',null,'Patient must belong to the organization');
select throws_ok($$update private.patient_ehr_identities set lookup_key_version=0
  where id=pg_temp.fixture('mp')$$,'23514',null,'Lookup versions are positive');
select throws_ok($$update private.patient_ehr_identities set external_id_hmac=decode('00','hex')
  where id=pg_temp.fixture('mp')$$,'23514',null,'Malformed lookup rejected');
select throws_ok($$update public.ehr_connections set fhir_base_url='https://example.invalid/changed'
  where id=pg_temp.fixture('one')$$,'23503',null,'Mapped source cannot be retargeted');
select lives_ok($$update public.ehr_connections set status='disabled',disabled_by=pg_temp.fixture('owner'),disabled_at=now()
  where id=pg_temp.fixture('two')$$,'Mapped connections can still be disabled');

insert into private.visit_ehr_identities(id,organization_id,connection_id,patient_identity_id,patient_id,visit_id,lookup_key_version,external_id_hmac)
select pg_temp.fixture(mapping),pg_temp.fixture('org'),pg_temp.fixture('one'),pg_temp.fixture(pm),
  pg_temp.fixture(patient),pg_temp.fixture(visit),1,digest(visit,'sha256')
from (values ('mv','mp','p','v'),('mw','mq','q','w')) m(mapping,pm,patient,visit);
select throws_ok($$update private.visit_ehr_identities set external_id_hmac=digest('v','sha256')
  where id=pg_temp.fixture('mw')$$,'23505',null,'Encounter cannot map to two patients in one source');
select throws_ok($$update private.visit_ehr_identities set visit_id=pg_temp.fixture('w')
  where id=pg_temp.fixture('mv')$$,'23503',null,'Canonical visit must match patient');
select throws_ok($$update private.visit_ehr_identities set patient_identity_id=pg_temp.fixture('mp2')
  where id=pg_temp.fixture('mv')$$,'23503',null,'Patient and encounter mappings must share their source');

insert into public.visit_artifacts(id,organization_id,connection_id,owner_id,import_key,encrypted_snapshot)
values (pg_temp.fixture('artifact'),pg_temp.fixture('org'),pg_temp.fixture('one'),pg_temp.fixture('owner'),'synthetic','synthetic');
select is(public.save_artifact_summary(pg_temp.fixture('artifact'),pg_temp.fixture('owner'),0,'draft',false),1,'Unlinked draft saved');
select is(public.save_artifact_summary(pg_temp.fixture('artifact'),pg_temp.fixture('owner'),1,'approved',true),2,'Unlinked approval saved');
select throws_ok($$update public.visit_artifacts set patient_id=pg_temp.fixture('p')
  where id=pg_temp.fixture('artifact')$$,'23514',null,'Reject partial links');
update public.visit_artifacts set patient_id=pg_temp.fixture('p'),visit_id=pg_temp.fixture('v'),visit_identity_id=pg_temp.fixture('mv')
where id=pg_temp.fixture('artifact');
select throws_ok($$update public.visit_artifacts set connection_id=pg_temp.fixture('two')
  where id=pg_temp.fixture('artifact')$$,'23503',null,'Reject a different source in the same organization');
select throws_ok($$update public.visit_artifacts set visit_identity_id=pg_temp.fixture('mw')
  where id=pg_temp.fixture('artifact')$$,'23503',null,'Reject a different patient encounter');
select is((select count(*) from public.summaries where visit_id=pg_temp.fixture('v')),0::bigint,'Link creates no summary copy');
insert into public.visit_sources(organization_id,patient_id,visit_id,source_type,source_text)
values(pg_temp.fixture('org'),pg_temp.fixture('p'),pg_temp.fixture('v'),'note','synthetic');
insert into public.conversations(organization_id,patient_id,visit_id)
values(pg_temp.fixture('org'),pg_temp.fixture('p'),pg_temp.fixture('v'));
select ok(not has_table_privilege(role_name,relation,'SELECT,INSERT,UPDATE,DELETE'),role_name || ' cannot access ' || relation)
from (values ('authenticated'),('anon'),('service_role')) roles(role_name)
cross join (values ('private.patient_ehr_identities'),('private.visit_ehr_identities')) relations(relation);

set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.fixture('admin')::text,true);
select is((select count(*) from public.patients where organization_id=pg_temp.fixture('org')),0::bigint,'Admin cannot list imported patients');
select is((select count(*) from public.visits where organization_id=pg_temp.fixture('org')),0::bigint,'Admin cannot list imported visits');
with changed as (update public.patients set is_imported=false where id=pg_temp.fixture('p') returning id)
select is(count(*),0::bigint,'Admin cannot relabel a protected patient') from changed;
select is((select count(*) from public.visit_sources where visit_id=pg_temp.fixture('v')),0::bigint,'Source cannot bypass patient scope');
select is((select count(*) from public.conversations where visit_id=pg_temp.fixture('v')),0::bigint,'Conversation cannot bypass visit scope');
select throws_ok($$insert into public.summaries(organization_id,patient_id,visit_id,content)
  values(pg_temp.fixture('org'),pg_temp.fixture('p'),pg_temp.fixture('v'),'synthetic')$$,'42501',null,'Admin cannot inject a summary');
select throws_ok($$insert into public.patients(organization_id,is_imported,encrypted_demographics,encryption_key_version)
  values(pg_temp.fixture('org'),true,'synthetic',1)$$,'42501',null,'Admin cannot forge a private patient');
select is((select count(*) from public.visit_artifacts where id=pg_temp.fixture('artifact')),0::bigint,'Admin cannot read owner evidence');
select is((select count(*) from public.artifact_summary_history where artifact_id=pg_temp.fixture('artifact')),0::bigint,'Admin cannot read revisions');
select set_config('request.jwt.claim.sub',pg_temp.fixture('owner')::text,true);
select is((select count(*) from public.patients where organization_id=pg_temp.fixture('org')),0::bigint,'Member cannot enumerate imported identities');
select is((select count(*) from public.visits where organization_id=pg_temp.fixture('org')),0::bigint,'Creator has no broad canonical read');
select is((select revision from public.visit_artifacts where id=pg_temp.fixture('artifact') and approved_at is not null
  and encrypted_summary='approved' and visit_id=pg_temp.fixture('v')),2,'Owner retains approved summary');
select is((select array_agg(encrypted_summary order by revision) from public.artifact_summary_history
  where artifact_id=pg_temp.fixture('artifact')),array['draft','approved'],'Owner retains both revisions in order');
reset role;
select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(7);
select has_table('public', 'epic_visit_sessions', 'Epic session table exists');
select ok((select relrowsecurity from pg_class where oid = 'public.epic_visit_sessions'::regclass), 'RLS enabled');
select ok(not has_table_privilege('anon', 'public.epic_visit_sessions', 'SELECT'), 'Anonymous clients cannot read sessions');
select ok(not has_table_privilege('authenticated', 'public.epic_visit_sessions', 'SELECT'), 'Signed-in clients cannot read sessions');
select ok(not has_table_privilege('authenticated', 'public.epic_visit_sessions', 'INSERT'), 'Signed-in clients cannot forge sessions');
select ok(has_table_privilege('service_role', 'public.epic_visit_sessions', 'SELECT,INSERT,UPDATE,DELETE'), 'Backend can manage sessions');
set local role service_role;
insert into public.epic_visit_sessions (id_hash, encrypted_payload, expires_at)
values (repeat('a', 64), 'synthetic-encrypted-payload', now() + interval '5 minutes');
reset role;
select is((select count(*) from public.epic_visit_sessions where id_hash = repeat('a', 64)), 1::bigint, 'Backend row is stored');
select * from finish();
rollback;

-- Short-lived sandbox SMART sessions; accessible only by the backend service role.
-- Both tokens and normalized patient data are application-encrypted.
create table public.epic_visit_sessions (
  id_hash text primary key,
  encrypted_payload text not null,
  expires_at timestamptz not null,
  lock_id uuid,
  lock_until timestamptz not null default '-infinity',
  constraint epic_visit_sessions_hash_check check (id_hash ~ '^[a-f0-9]{64}$')
);
alter table public.epic_visit_sessions enable row level security;
revoke all on public.epic_visit_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.epic_visit_sessions to service_role;
create index epic_visit_sessions_expiry_idx on public.epic_visit_sessions (expires_at);
comment on table public.epic_visit_sessions is
  'Encrypted sandbox SMART sessions, bounded by token expiry; no browser Data API access.';

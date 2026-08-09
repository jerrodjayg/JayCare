create table public.internal_admins (
  user_id uuid not null,

  constraint internal_admins_pkey primary key (user_id),
  constraint internal_admins_user_id_fkey
    foreign key (user_id)
    references auth.users (id)
    on delete cascade
);

alter table public.internal_admins enable row level security;

revoke all privileges
  on table public.internal_admins
  from PUBLIC, anon, authenticated;

create function public.is_internal_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.internal_admins as internal_admin
      where internal_admin.user_id = (select auth.uid())
    );
$$;

revoke all privileges
  on function public.is_internal_admin()
  from PUBLIC, anon, authenticated;

grant execute
  on function public.is_internal_admin()
  to authenticated;

do $$
begin
  if exists (select 1 from public.organization_invites) then
    raise exception
      'Cannot simplify organization_invites while legacy invite rows exist'
      using hint =
        'Resolve existing invite lifecycle state before applying this migration.';
  end if;
end;
$$;

alter table public.organizations
  add column company_phone text,
  add column address_line_1 text,
  add column address_line_2 text,
  add column city text,
  add column state text,
  add column postal_code text,
  add column country text;

drop policy organization_invites_select_for_admins
  on public.organization_invites;

drop policy organization_invites_insert_for_admins
  on public.organization_invites;

revoke select, insert
  on table public.organization_invites
  from authenticated;

drop index public.organization_invites_invited_by_idx;
drop index public.organization_invites_organization_id_invited_by_idx;

alter table public.organization_invites
  drop constraint organization_invites_invited_by_fkey,
  drop constraint organization_invites_inviter_membership_fkey,
  drop constraint organization_invites_membership_role_check,
  drop constraint organization_invites_expires_after_created_check,
  drop constraint organization_invites_accepted_after_created_check,
  drop constraint organization_invites_accepted_before_expiry_check,
  drop column membership_role,
  drop column invited_by,
  drop column expires_at,
  drop column accepted_at,
  drop column created_at;

alter table public.organization_invites
  rename column invited_email to recipient_email;

alter table public.organization_invites
  rename column token_hash to invite_token_hash;

alter table public.organization_invites
  rename constraint organization_invites_invited_email_normalized_check
  to organization_invites_recipient_email_normalized_check;

alter table public.organization_invites
  rename constraint organization_invites_token_hash_not_blank_check
  to organization_invites_invite_token_hash_not_blank_check;

alter table public.organization_invites
  rename constraint organization_invites_token_hash_key
  to organization_invites_invite_token_hash_key;

alter index public.organization_invites_invited_email_idx
  rename to organization_invites_recipient_email_idx;

alter table public.staff_profiles
  add column phone_number text;

alter table public.staff_profiles
  drop constraint staff_profiles_job_title_not_blank_check,
  drop column job_title;

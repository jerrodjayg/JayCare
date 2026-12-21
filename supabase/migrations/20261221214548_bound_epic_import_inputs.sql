-- Bound work before reading the verification key, hashing ciphertext or taking locks.
alter function public.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text) set schema private;
revoke all on function private.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)
  from public, anon, authenticated, service_role;

create function public.import_epic_artifact(
  p_key_id text, p_org uuid, p_connection uuid, p_artifact uuid, p_import_key text,
  p_client text, p_issuer text, p_snapshot text, p_expires bigint, p_signature text
) returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if octet_length(p_key_id) > 48 or octet_length(p_import_key) > 64 or octet_length(p_signature) > 64
      or octet_length(p_client) > 1024 or octet_length(p_issuer) > 256
      or octet_length(p_snapshot) > 16777216 then
    raise exception 'Import unavailable';
  end if;
  return private.import_epic_artifact(p_key_id,p_org,p_connection,p_artifact,p_import_key,
    p_client,p_issuer,p_snapshot,p_expires,p_signature);
end $$;
revoke all on function public.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)
  from public, anon, authenticated, service_role;
grant execute on function public.import_epic_artifact(text,uuid,uuid,uuid,text,text,text,text,bigint,text)
  to authenticated;

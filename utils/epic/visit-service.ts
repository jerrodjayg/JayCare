import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { EpicError, type EpicSession } from "./smart";
import { getConfig } from "./server";
import { decryptSession, encryptSession, sessionHash } from "./session-crypto";
import { loadBoundVisit, loadVisit, type StoredVisitSession, type VisitStore } from "./visit-service-core";
import { requireEpicAccess, sameBinding } from "./access";

export const SESSION_COOKIE = "jaycare_epic_session";
function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) throw new EpicError("Epic visit storage is not configured.", 503);
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
function hash(id: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) throw new EpicError("Epic session is missing. Relaunch JayCare from Epic.", 401);
  return sessionHash(id);
}
function storageError() { return new EpicError("Epic visit storage is unavailable.", 503); }
export async function createVisitSession(session: EpicSession): Promise<string> {
  const { binding } = await requireEpicAccess();
  if (!sameBinding(session.binding, binding)) throw new EpicError("Epic session access denied.", 403);
  const db = database(), id = randomBytes(32).toString("base64url"), idHash = hash(id);
  // Request-driven expiry cleanup only; never fetches Epic and uses no timer.
  const cleanup = await db.from("epic_visit_sessions").delete().lt("expires_at", new Date().toISOString());
  if (cleanup.error) throw storageError();
  const { error } = await db.from("epic_visit_sessions").insert({ id_hash: idHash,
    encrypted_payload: encryptSession({ session }, idHash, getConfig()), expires_at: new Date(session.expiresAt).toISOString() });
  if (error) throw storageError();
  return id;
}
const store: VisitStore = {
  async load(id) {
    const { binding } = await requireEpicAccess();
    const idHash = hash(id);
    const { data, error } = await database().from("epic_visit_sessions").select("encrypted_payload,expires_at").eq("id_hash", idHash).maybeSingle();
    if (error) throw storageError();
    if (!data || Date.parse(data.expires_at) <= Date.now()) throw new EpicError("Epic session expired. Relaunch JayCare from Epic.", 401);
    const value = decryptSession<StoredVisitSession>(data.encrypted_payload, idHash, getConfig());
    if (!sameBinding(value.session.binding, binding)) throw new EpicError("Epic session access denied.", 403);
    if (value.session.expiresAt <= Date.now()) throw new EpicError("Epic session expired. Relaunch JayCare from Epic.", 401);
    return value;
  },
  async lock(id) {
    const lock = randomUUID();
    const { data, error } = await database().from("epic_visit_sessions").update({ lock_id: lock, lock_until: new Date(Date.now() + 60000).toISOString() })
      .eq("id_hash", hash(id)).lt("lock_until", new Date().toISOString()).gt("expires_at", new Date().toISOString()).select("id_hash").maybeSingle();
    if (error) throw storageError();
    if (!data) throw new EpicError("A visit pull is already running. Try again shortly.", 409);
    return lock;
  },
  async save(id, lock, value) {
    const idHash = hash(id);
    const { data, error } = await database().from("epic_visit_sessions").update({ encrypted_payload: encryptSession(value, idHash, getConfig()) })
      .eq("id_hash", idHash).eq("lock_id", lock).gt("lock_until", new Date().toISOString())
      .gt("expires_at", new Date().toISOString()).select("id_hash").maybeSingle();
    if (error || !data) throw storageError();
  },
  async unlock(id, lock) {
    const { error } = await database().from("epic_visit_sessions").update({ lock_id: null, lock_until: new Date(0).toISOString() }).eq("id_hash", hash(id)).eq("lock_id", lock);
    if (error) console.warn("Epic visit lock release failed");
  },
};
export const getJayCareVisit = (id: string) => loadVisit(id, false, store);
export const getBoundImportVisit = (id: string) => loadBoundVisit(id, false, store);
export const refreshJayCareVisit = (id: string) => loadVisit(id, true, store);

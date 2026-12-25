import { randomUUID } from "node:crypto";
import { EpicError, type EpicSession } from "./smart.ts";
import { normalizeVisit } from "./normalize.ts";
import { fetchVisitResources } from "./fhir.ts";
import type { JayCareVisit } from "./visit-types.ts";

export type StoredVisitSession = { session: EpicSession; visit?: JayCareVisit; occurrenceId?: string };
export interface VisitStore {
  load(id: string): Promise<StoredVisitSession>;
  lock(id: string): Promise<string>;
  save(id: string, lock: string, value: StoredVisitSession): Promise<void>;
  unlock(id: string, lock: string): Promise<void>;
}
export async function loadVisit(id: string, refresh: boolean, store: VisitStore, fetcher: typeof fetch = fetch): Promise<JayCareVisit> {
  return (await loadBoundVisit(id, refresh, store, fetcher)).visit;
}

export async function loadBoundVisit(id: string, refresh: boolean, store: VisitStore, fetcher: typeof fetch = fetch) {
  const current = await store.load(id);
  if (!refresh && current.visit) return { ...current, visit: current.visit };
  const lock = await store.lock(id);
  try {
    const latest = await store.load(id);
    if (!refresh && latest.visit) return { ...latest, visit: latest.visit };
    // Coalesce refreshes whose caller observed the older snapshot before another pull completed.
    if (refresh && latest.visit && latest.visit.lastRefreshedAt !== current.visit?.lastRefreshedAt) return { ...latest, visit: latest.visit };
    const { data, issues } = await fetchVisitResources(latest.session, fetcher);
    // Do not replace a known snapshot with empty arrays caused by a failed refresh.
    if (latest.visit && issues.some(i => i.code === "unavailable" || i.code === "incomplete")) {
      throw new EpicError("Epic refresh was incomplete. The previous visit is still available; retry manually.", 502);
    }
    const visit = normalizeVisit(data, new Date().toISOString(), latest.visit?.pulledAt, issues);
    const pull = { session: latest.session, visit, occurrenceId: randomUUID() };
    await store.save(id, lock, pull);
    return pull;
  } finally { await store.unlock(id, lock); }
}

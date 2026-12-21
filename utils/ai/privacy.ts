// Node-only policy. All input is potentially protected, including synthetic-looking
// or minimized text. No caller-supplied classification can bypass this gate.
export type AiDestination = { provider: string; endpoint: string; model: string };

export class AiPrivacyError extends Error {
  constructor() { super("Clinical AI request unavailable."); this.name = "AiPrivacyError"; }
}

function endpointKey(value: string): string {
  const url = new URL(value);
  const local = ["127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && local))) throw new AiPrivacyError();
  return url.href;
}

export function assertClinicalDestination(destination: AiDestination): void {
  try {
    const endpoint = endpointKey(destination.endpoint);
    // Deliberately empty by default, including loopback. Approval is an operator
    // decision after reviewing the service's handling of clinical information.
    const entries: unknown = JSON.parse(process.env.AI_CLINICAL_DESTINATIONS ?? "[]");
    if (!Array.isArray(entries) || !entries.some(entry => entry &&
      entry.provider === destination.provider && entry.model === destination.model &&
      typeof entry.endpoint === "string" && endpointKey(entry.endpoint) === endpoint)) throw new AiPrivacyError();
  } catch { throw new AiPrivacyError(); }
}

/** Keep fetch failures, JSON parse snippets, upstream bodies and causes out of
 * application error reports. Never retry against a different destination. */
export async function clinicalJsonRequest(destination: AiDestination, init: RequestInit): Promise<unknown> {
  try {
    assertClinicalDestination(destination);
    const response = await fetch(destination.endpoint, {
      ...init, redirect: "error", cache: "no-store",
      signal: init.signal ?? AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new AiPrivacyError();
    return await response.json();
  } catch { throw new AiPrivacyError(); }
}

export async function safeClinicalOperation<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); } catch { throw new AiPrivacyError(); }
}

// Node-only protocol helpers. Credentials are supplied only by server routes.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

export const SANDBOX_ISSUER = "https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4";
export const TRANSACTION_SECONDS = 600;
export type EpicConfig = { clientId: string; clientSecret: string; redirectUri: string };
type Binding = { userId: string; connectionId: string; organizationId: string };
type Transaction = { state: string; verifier: string; issuer: string; tokenEndpoint: string; authMethod: string; expires: number; binding?: Binding };
export type PatientSummary = { id: string; name: string; birthDate: string; gender: string };
export type EpicSession = { issuer: string; accessToken: string; patientId: string; encounterId?: string; referralReferences?: string[]; expiresAt: number; binding?: Binding };
export const VISIT_SCOPES = "launch user/Patient.r user/Encounter.rs user/Condition.rs user/MedicationRequest.rs user/AllergyIntolerance.rs user/Observation.rs user/DiagnosticReport.rs user/Procedure.rs user/CarePlan.rs user/ServiceRequest.rs";

export class EpicError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export function parameter(params: URLSearchParams, name: string, max = 4096): string {
  const values = params.getAll(name);
  if (values.length !== 1 || !values[0].trim() || values[0].length > max) {
    throw new EpicError(`Missing or invalid ${name} parameter. Relaunch JayCare from Epic.`);
  }
  return values[0];
}

export function validateIssuer(raw: string): string {
  // Exact trust boundary, not an OAuth endpoint override. Never discover arbitrary URLs.
  if (raw !== SANDBOX_ISSUER && raw !== `${SANDBOX_ISSUER}/`) {
    throw new EpicError("This integration accepts only Epic's public R4 sandbox issuer.");
  }
  return raw;
}

function endpoint(raw: unknown): string {
  if (typeof raw !== "string") throw new EpicError("Epic discovery returned an invalid endpoint.", 502);
  const url = new URL(raw);
  if (url.origin !== "https://fhir.epic.com" || url.username || url.password || url.search || url.hash ||
      !url.pathname.startsWith("/interconnect-fhir-oauth/oauth2/")) {
    throw new EpicError("Epic discovery returned an untrusted endpoint.", 502);
  }
  return url.href;
}

async function jsonRequest(url: string, init: RequestInit, fetcher: typeof fetch, message: string, tokenRequest = false): Promise<Record<string, unknown>> {
  let diagnostic = "network request failed or timed out";
  try {
    const response = await fetcher(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
    diagnostic = `HTTP ${response.status}`;
    if (!response.ok) {
      if (tokenRequest) {
        // Only recognized protocol codes may reach the screen. Never include
        // error_description, headers, URLs, or arbitrary upstream values.
        const failure: unknown = await response.json().catch(() => null);
        const oauthError = failure && typeof failure === "object" && "error" in failure ? failure.error : undefined;
        const allowed = ["invalid_client", "invalid_grant", "invalid_request", "unauthorized_client",
          "unsupported_grant_type", "invalid_scope", "server_error", "temporarily_unavailable"];
        if (typeof oauthError === "string" && allowed.includes(oauthError)) diagnostic += `; ${oauthError}`;
      }
      throw new Error();
    }
    diagnostic = `HTTP ${response.status}; invalid JSON response`;
    const value: unknown = await response.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    // Never relay upstream bodies, token responses, URLs, or exception details.
    throw new EpicError(tokenRequest ? `${message} Diagnostic: ${diagnostic}.` : message, 502);
  }
}

function cookieKey(config: EpicConfig) {
  // Domain-separated key: works across Vercel instances without a new secret or database.
  return Buffer.from(hkdfSync("sha256", config.clientSecret, config.clientId,
    `jaycare/epic/launch/v1:${config.redirectUri}`, 32));
}

function seal(transaction: Transaction, config: EpicConfig): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cookieKey(config), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(transaction), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function open(cookie: string | undefined, state: string, config: EpicConfig): Transaction {
  try {
    if (!cookie || cookie.length > 3800 || !/^[A-Za-z0-9_-]{43}$/.test(state)) throw new Error();
    const bytes = Buffer.from(cookie, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", cookieKey(config), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const tx: Transaction = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
    if (typeof tx.state !== "string" || tx.state.length !== state.length ||
        !timingSafeEqual(Buffer.from(tx.state), Buffer.from(state)) ||
        !Number.isFinite(tx.expires) || tx.expires <= Date.now() ||
        !/^[A-Za-z0-9_-]{43}$/.test(tx.verifier)) throw new Error();
    validateIssuer(tx.issuer);
    endpoint(tx.tokenEndpoint);
    if (!["client_secret_basic", "client_secret_post"].includes(tx.authMethod)) throw new Error();
    return tx;
  } catch {
    throw new EpicError("Launch session is missing, expired, or invalid. Relaunch JayCare from Epic.");
  }
}

export async function startLaunch(params: URLSearchParams, config: EpicConfig, fetcher: typeof fetch = fetch, binding?: Binding) {
  const issuer = validateIssuer(parameter(params, "iss"));
  const launch = parameter(params, "launch");
  const discovery = await jsonRequest(`${issuer.replace(/\/$/, "")}/.well-known/smart-configuration`,
    { headers: { Accept: "application/json" } }, fetcher, "Unable to discover Epic authorization configuration.");
  const authorize = new URL(endpoint(discovery.authorization_endpoint));
  const tokenEndpoint = endpoint(discovery.token_endpoint);
  const methods = discovery.token_endpoint_auth_methods_supported;
  // Sandbox compatibility test: prefer form-body authentication when advertised.
  // Choose once per launch; never retry a single-use code with another method.
  const authMethod = Array.isArray(methods) && methods.includes("client_secret_post")
    ? "client_secret_post" : methods === undefined || (Array.isArray(methods) && methods.includes("client_secret_basic"))
      ? "client_secret_basic" : "";
  if (!authMethod) throw new EpicError("Epic does not advertise supported confidential-client authentication.", 502);
  const pkce = discovery.code_challenge_methods_supported;
  if (pkce !== undefined && (!Array.isArray(pkce) || !pkce.includes("S256"))) {
    throw new EpicError("Epic does not advertise S256 PKCE support.", 502);
  }
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const query = { response_type: "code", client_id: config.clientId, redirect_uri: config.redirectUri,
    // Clinician-facing SMART v2: read/search only the registered visit resource families.
    // EHR launch supplies patient context; launch/patient is for standalone selection.
    scope: VISIT_SCOPES, aud: issuer, launch, state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" };
  for (const [key, value] of Object.entries(query)) authorize.searchParams.set(key, value);
  return { authorizationUrl: authorize.href, cookie: seal({ state, verifier, issuer, tokenEndpoint, authMethod,
    expires: Date.now() + TRANSACTION_SECONDS * 1000, binding }, config) };
}

export async function exchangeLaunch(params: URLSearchParams, cookie: string | undefined, config: EpicConfig,
  fetcher: typeof fetch = fetch): Promise<EpicSession> {
  const tx = open(cookie, parameter(params, "state", 128), config);
  if (params.has("error")) throw new EpicError("Epic authorization was denied or failed. Relaunch JayCare from Epic.");
  const code = parameter(params, "code");
  const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: config.redirectUri,
    code_verifier: tx.verifier });
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (tx.authMethod === "client_secret_basic") {
    const encode = (value: string) => new URLSearchParams({ v: value }).toString().slice(2);
    headers.Authorization = `Basic ${Buffer.from(`${encode(config.clientId)}:${encode(config.clientSecret)}`).toString("base64")}`;
  } else {
    body.set("client_id", config.clientId);
    body.set("client_secret", config.clientSecret);
  }
  const token = await jsonRequest(tx.tokenEndpoint, { method: "POST", headers, body }, fetcher,
    `Epic token exchange failed. Check sandbox credentials and redirect registration, then relaunch. Authentication: ${tx.authMethod}.`, true);
  if (typeof token.access_token !== "string" || !token.access_token || /[\r\n]/.test(token.access_token) ||
      typeof token.token_type !== "string" || token.token_type.toLowerCase() !== "bearer") {
    throw new EpicError("Epic returned an invalid access token response.", 502);
  }
  if (typeof token.patient !== "string" || !/^[A-Za-z0-9.-]{1,64}$/.test(token.patient)) {
    throw new EpicError("Epic did not return valid patient context. Launch JayCare from a sandbox patient chart.", 502);
  }
  if (token.encounter !== undefined && (typeof token.encounter !== "string" || !/^[A-Za-z0-9.-]{1,64}$/.test(token.encounter))) {
    throw new EpicError("Epic returned invalid encounter context.", 502);
  }
  const seconds = typeof token.expires_in === "number" && token.expires_in > 0 ? Math.min(token.expires_in, 3600) : 300;
  const referralReferences = Array.isArray(token.fhirContext) ? token.fhirContext.flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const reference = (value as Record<string, unknown>).reference;
    return typeof reference === "string" && /^ServiceRequest\/[A-Za-z0-9.-]{1,64}$/.test(reference) ? [reference] : [];
  }).slice(0, 100) : [];
  return { issuer: tx.issuer, accessToken: token.access_token, patientId: token.patient, referralReferences,
    encounterId: token.encounter as string | undefined, expiresAt: Date.now() + seconds * 1000, binding: tx.binding };
}

// Compatibility helper for the original patient-only protocol tests and consumers.
export async function finishLaunch(params: URLSearchParams, cookie: string | undefined, config: EpicConfig,
  fetcher: typeof fetch = fetch): Promise<PatientSummary> {
  const session = await exchangeLaunch(params, cookie, config, fetcher);
  const patient = await jsonRequest(`${session.issuer.replace(/\/$/, "")}/Patient/${encodeURIComponent(session.patientId)}`,
    { headers: { Authorization: `Bearer ${session.accessToken}`, Accept: "application/fhir+json" } }, fetcher,
    "Unable to retrieve the sandbox patient. Confirm Patient.Read (R4) access and relaunch.");
  if (patient.resourceType !== "Patient" || patient.id !== session.patientId) {
    throw new EpicError("Epic returned an unexpected patient resource.", 502);
  }
  const names = Array.isArray(patient.name) ? patient.name.filter((n): n is Record<string, unknown> => !!n && typeof n === "object") : [];
  const name = names.find(n => n.use === "official") ?? names.find(n => n.use === "usual") ?? names[0];
  const parts = name ? [...(Array.isArray(name.given) ? name.given.filter(v => typeof v === "string") : []),
    typeof name.family === "string" ? name.family : ""].filter(Boolean).join(" ") : "";
  return { id: session.patientId, name: parts || (typeof name?.text === "string" ? name.text : "Not provided"),
    birthDate: typeof patient.birthDate === "string" ? patient.birthDate : "Not provided",
    gender: typeof patient.gender === "string" ? patient.gender : "Not provided" };
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

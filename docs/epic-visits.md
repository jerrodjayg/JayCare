# Epic visit backend

**November 23, 2026 update:** SMART sessions now require JayCare sign-in and an approved configured Epic connection, and are bound to the importing provider. Callback now redirects to `/ehr/import`; old unbound sessions require relaunch. The saved artifact and summary UI flow, configuration, authorization, and validation are described in `Summary_Workspace.md`.

The working SMART authorization flow now creates an opaque browser session and redirects to `/ehr/visit`. No raw FHIR resources or Epic credentials are returned to the browser. The JSON response is the normalized `JayCareVisit` and does contain the authorized sandbox patient's clinical information.

## Setup

1. Apply `supabase/migrations/20260918202912_epic_visit_sessions.sql` through the project's normal migration workflow.
2. Set server-only `SUPABASE_SERVICE_ROLE_KEY` for the same project as `NEXT_PUBLIC_SUPABASE_URL`. Keep the existing `EPIC_CLIENT_ID`, `EPIC_CLIENT_SECRET`, and `EPIC_REDIRECT_URI`.
3. For the temporary inspector, set `EPIC_DEBUG_VIEW=true`. Its default is disabled (404).
4. Deploy and start a **fresh** Epic launch. The previous Patient-only authorization cannot grant the new resource scopes. Verify that the registered R4 APIs grant the requested read/search permissions.

Requested SMART v2 scopes: `launch user/Patient.r user/Encounter.rs user/Condition.rs user/MedicationRequest.rs user/AllergyIntolerance.rs user/Observation.rs user/DiagnosticReport.rs user/Procedure.rs user/CarePlan.rs user/ServiceRequest.rs`. No writes, offline access, AI, or token-refresh permissions are requested. The existing confidential-client authentication and PKCE behavior are retained.

## Calling the service

- `GET /ehr/visit`: first call fetches and stores a snapshot; subsequent calls return that snapshot without Epic requests.
- `POST /ehr/visit`: explicit manual refresh using the same HttpOnly session cookie. Requires an `Origin` matching the registered callback origin. No body or patient/encounter ID is accepted from the client.
- `GET /ehr/debug`: optional escaped HTML/JSON inspector using the same authenticated session and cached service. There is no refresh button.
- Server consumers use `getJayCareVisit(sessionId)` or `refreshJayCareVisit(sessionId)` from `utils/epic/visit-service.ts`. Shared types live in `visit-types.ts`; pure mapping lives in `normalize.ts`.

Future frontend call: `fetch('/ehr/visit', { method: 'POST', credentials: 'same-origin' })`. Handle HTTP 409 as an in-progress pull and offer a later manual retry, not polling. HTTP 401 requires a new Epic launch. HTTP 502 on refresh preserves the previous snapshot; GET retrieves it while the session remains valid.

`pulledAt` is set when the first normalized snapshot is built. Successful refreshes keep it and replace `lastRefreshedAt`. A new SMART session starts a new snapshot lifetime. There is no background work, timer, browser storage, or module-global patient cache.

## Scope and fidelity

Launch encounter context is authoritative and checked against the launched patient. Queries use patient and encounter filters and responses are checked again locally. AllergyIntolerance remains patient-level. If the launch has no encounter, the service returns available **patient-scoped** resources, `encounter: {}`, `dataScope: "patient"`, and `missing-encounter`. It never guesses that a historical encounter is current. Consumers must inspect `dataScope` and `issues` before producing a visit summary or answering visit-specific questions.

The adapter requests reason-for-visit and encounter-diagnosis Conditions separately, vital-sign Observations, DiagnosticReports, medication requests, allergies, procedures, encounter CarePlans, and ServiceRequest orders. It follows report result Observation references for numeric/text results. Observation.Read for lab results may require registration beyond Observation vital signs; unavailable result reads are explicitly flagged, never inferred from report titles.

Epic's Referral API is read-by-ID: referral references supplied in SMART `fhirContext`, CarePlan activities, or orders are followed. A launch without a referral reference produces `ServiceRequest.referral / reference-required`; this does **not** mean the patient has no referrals. This implementation does not add DocumentReference scope/search solely to discover referral IDs.

Clinical strings are not paraphrased, dates keep source precision/timezones, units and quantity comparators are retained, BP panels become individual components, and each dosage instruction gets a medication entry. `instructions`, `dosageDetails`, and `authoredOn` preserve medication qualifiers/rates/timing that the small display fields cannot capture. Missing values are omitted, not converted to zero. Diagnostic report conclusions and underlying Observation measurements are distinct entries. Narrative HTML, PDF attachments, and binary documents are not rendered or downloaded.

An empty section plus an `unavailable`/`incomplete` issue must not be interpreted as a negative finding. Initial loads can produce explicitly partial snapshots; unsuccessful refreshes retain the previous snapshot instead of erasing known data. Pagination stops at 10 pages per search, linked result/referral reads at 100, and a pull has a 45-second network deadline. Limits are flagged as incomplete. There are no automatic retries.

## Storage and security

The encrypted database payload contains the access token and normalized snapshot. AES-256-GCM uses a domain-separated key derived from the existing Epic client secret and binds ciphertext to the hashed opaque session ID. Rotating the Epic secret invalidates these short-lived sessions. The browser cookie contains only 32 random bytes, with HttpOnly, SameSite=Lax, and production Secure attributes; only its SHA-256 hash is stored in the database.

The table denies browser roles all access and is accessed through a server-only service-role client. Session lifetime is capped at one hour or token expiry, whichever is sooner (five minutes if Epic omits expiry). Refresh tokens are discarded; after expiry the user relaunches. Expired rows are inaccessible immediately and deleted on subsequent launches. Deployments with no further launches retain encrypted expired rows until operational cleanup; this is sandbox session storage, not a longitudinal clinical-record retention system.

Database leases serialize pulls across server instances. A crashed request's lease expires after 60 seconds. Responses are private/no-store, no-referrer, noindex, and frame-restricted. Cross-origin refresh POSTs are rejected. Logs contain fixed source labels only; never tokens, secrets, patient IDs, clinical payloads, upstream bodies, or callback URLs. Configure hosting/proxy access logs to redact OAuth query strings as well.

## Validation

Run `npm run test:epic`, `npx tsc --noEmit`, and targeted ESLint. Database privilege coverage is in `supabase/tests/database/11_epic_visit_sessions.test.sql` and runs with the existing database test suite after migrations.

Sandbox acceptance: launch JayCare, inspect `/ehr/visit` or `/ehr/debug`, confirm patient and encounter context, and inspect `issues`. Reload twice and confirm both timestamps stay fixed. Make a same-origin POST and confirm only `lastRefreshedAt` changes. Check a patient with missing sections and a patient-only launch. Repeated GETs must not generate Epic traffic. An actual fresh launch is required to verify upstream registration and live data; synthetic tests cannot establish that.

Public API references checked during implementation: [reason for visit](https://fhir.epic.com/Specifications?api=10208), [encounter diagnosis](https://fhir.epic.com/Specifications?api=952), [encounter CarePlan](https://fhir.epic.com/Specifications?api=1067), [orders](https://fhir.epic.com/Specifications?api=1054), [referral read](https://fhir.epic.com/Specifications?api=10164).

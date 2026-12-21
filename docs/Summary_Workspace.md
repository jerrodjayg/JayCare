# Epic artifacts and summary workspace

Implemented November 23, 2026. This is a sandbox workflow, not production clinical deployment readiness.

**December 10, 2026 local validation:** Existing Epic migrations are now applied to the preserved local database. All 436 pgTAP assertions, 126 application unit tests (including six artifact tests), six provider integration tests, TypeScript, targeted ESLint and production build passed. Full lint still reports 14 existing navigation errors in `app/privacy/page.tsx`. No deployment, remote database changes or reset were performed. See [Epic database architecture review](Epic_Database_Architecture_Review.md) for the verified catalog inventory, unresolved import authorization race and proposed patient/visit integration. No proposed relationships or new migrations have been implemented.

## Flow and access

Epic launch -> JayCare sign-in if needed -> active configured Epic connection check -> SMART authorization -> explicit import -> encrypted saved artifact -> provider summary workspace.

The initial deployment supports one server-configured `EPIC_CONNECTION_ID`. An administrator must provision and independently verify its organization association, app registration and sandbox FHIR endpoint before activating it. A URL or issuer alone is not evidence of organization ownership. There is no connection-provisioning UI or Epic clinician SSO mapping in this change.

This initial sandbox flow assumes a top-level browser window, not an embedded EHR iframe. Existing frame restrictions are retained. Embedded launches require a separately verified framing and browser-cookie design.

`authorized_epic_connection` checks current staff membership, connection approval/activity, app client ID, sandbox environment, exact sandbox endpoint and registration revocation. Sealed OAuth state binds the launch to that staff UUID, organization and connection. Callback and clinical session reads recheck this binding. Pre-login launch context is encrypted in a ten-minute HttpOnly cookie. Login accepts only the fixed `next=epic` continuation, not arbitrary redirect URLs. Old unbound Epic sessions require a fresh launch.

Artifacts are private to the importing provider. Membership alone, organization admin status and internal JayCare admin status do not confer artifact access. Database RLS independently checks ownership, current organization membership, active approved connection and active registration. Disabled connections, disabled registrations and removed membership prevent subsequent reads and writes. Already loaded browser data cannot be recalled.

## Artifact data and lifecycle

`visit_artifacts` holds immutable, encrypted normalized `JayCareVisit` snapshots, organization/connection/owner references, a hashed duplicate key, encrypted current summary, revision and approval metadata. Artifacts do not create or merge rows in the existing patients/visits tables. Only encounter-scoped snapshots can be imported; no historical encounter is guessed for patient-only launches.

The duplicate key covers patient ID, encounter ID and snapshot refresh timestamp within owner and connection. Repeating the same import opens the same artifact. A refreshed snapshot creates a new artifact version; the older artifact and summary remain tied to the older evidence. Versions are separate list entries, not a longitudinal patient record or version-comparison UI.

Snapshots and summaries use AES-256-GCM with separate authenticated context labels. `ARTIFACT_ENCRYPTION_KEY` is a separate server-only random 32-byte key represented as 64 hex characters. Back it up securely; rotation without a migration makes old artifacts unreadable. Ciphertexts are stored in Postgres; tokens and credentials never enter artifacts. There is no automatic retention/deletion policy yet. Define retention, key management and operational access policies before real PHI deployment.

The service-role client is limited to encrypted Epic session management, server-validated artifact insertion and a backend-only summary-save RPC. User identity and access are verified using the signed-in client before those operations. Normal artifact reads use the signed-in RLS-enforced client. Browser roles cannot insert artifacts, update them directly or call the summary-save RPC. The RPC rechecks actor ownership, membership and connection/registration activity transactionally, locks the artifact, checks the expected revision, writes history and updates approval together.

## Burst 1: AI privacy (December 17, 2026)

This section supersedes the original generation/privacy/setup descriptions below. Summary evidence now passes through `utils/artifacts/privacy.ts`. It removes known full patient names and DOBs from retained text, recognizable email/phone/SSN and labeled identity fields, FHIR patient/resource references and links. Nested JSON dosage/timing strings are scanned too; nonclinical identity/reference metadata is removed. Bare resource IDs are not blindly replaced: an ID such as `100` must not erase a `100 mg` dose. Unknown dosage extensions/modifier extensions stop generation rather than silently removing potentially meaningful clinical evidence. The encrypted snapshot and provider evidence display are unchanged.

This is best-effort minimization, **not formal de-identification**. Unknown names, addresses, alternate DOB formats, narrative identifiers and indirect identifying details can remain. All remaining clinical information, including RAG questions and embedding input, is treated as potentially protected information.

`utils/ai/privacy.ts` gates every outbound Ollama, Anthropic, OpenAI embedding and Voyage embedding request using the server-only `AI_CLINICAL_DESTINATIONS` JSON array. Each entry must match `provider`, full `endpoint` and `model`. Default `[]` means no outbound clinical model calls, including loopback, are implicitly approved. No synthetic/unclassified flag bypass exists. A hypothetical example for a locally reviewed service:

```json
[{"provider":"ollama","endpoint":"http://127.0.0.1:11434/api/chat","model":"your-reviewed-model"}]
```

This example does not approve that service. Configure only after organizational review of the exact service, model, clinical-data handling and applicable agreements. No destination was approved or configured during Burst 1. HTTPS is required except literal loopback IPs; URL credentials, queries and fragments are rejected. Policy is checked per request, even on cached adapters. Redirects fail, requests are not cached, and failures never switch destinations. Existing local in-process embeddings and extractive tests do not transmit clinical text and need no network approval. New network adapters must use this gate.

AI network, upstream-status, response-JSON and adapter-shape failures become fixed errors without upstream bodies, causes, URLs, prompts or credentials. Application adapters emit no clinical logs. External proxy, hosting, APM and fetch instrumentation must independently suppress bodies and authorization headers; application code cannot control those services. Evaluation scripts must use trusted synthetic fixtures only: they intentionally print fixture questions and answers.

No database relationships, identity linking, organization onboarding, retrieval sufficiency, escalation, persistence or approval behavior changed. Live model clinical quality and a complete authenticated import/save round trip remain unverified here.

Validation: before changes, 99 relevant artifact/Epic/RAG tests passed; after changes the same suites plus three privacy tests passed (102 total). The broader application unit suite passed all 129 tests, including provider/onboarding regressions and excluding database integration. TypeScript and targeted ESLint passed. Synthetic fixtures and mocked AI requests exclusively; no live model or production access. Independent correctness/security reviews found ID/clinical-value collisions, unknown-extension evidence loss and unsafe invalid-URL errors; all were corrected and re-reviewed with no remaining blockers. Named review skills were unavailable, so two independent agents reviewed the actual implementation directly. No database reset, migration, deployment or commit was performed. Burst 2 remains unimplemented, pending review of this work.

## Workspace and generation

Routes: `/provider/artifacts` (latest 50 imports), `/provider/artifacts/[artifactId]`, `/ehr/import`. The existing dashboard links to imported visits. The workspace follows the supplied two-column reference: clinical evidence cards left, editable sectioned summary right, save/approve banner, regeneration and expanded preview. No photos or MRNs are fabricated. Empty cards say “None imported”; import warnings remain visible. Missing data does not mean a confirmed negative finding.

Generation uses the existing configurable Ollama/Anthropic adapter with a larger summary output budget, bounded requests and saved clinical evidence. Top-level demographics and resource IDs are omitted from prompts, subject to the free-text limitations below. Input over 24,000 characters and patient-only context fail explicitly, without truncation. The six-section JSON response is schema-validated. Evidence category links identify supplied input, not verified claim-level support. The model is instructed to preserve doses/frequencies and uncertainty and omit unsupported advice. This does not solve the separate RAG evidence-sufficiency problem; clinical correctness still requires provider review and broader evaluation.

Top-level demographic and resource-ID fields are omitted from evidence; this is **not de-identification**. Clinical free text and preserved dosage details/extensions can still contain identifiers and must be treated as PHI. New imports now preserve diagnosis/allergy clinical and verification statuses in evidence and provider display. Previously saved snapshots cannot recover discarded statuses without a deliberate refresh/reimport. Summary validation also checks the serialized UTF-8/encryption envelope against the existing database ciphertext cap, including Unicode and JSON-escaping overhead; oversized edits receive an explicit safe save error.

Generate does not automatically save. Regenerate replaces only the selected section in browser state after confirmation; it currently generates the full candidate summary and uses that section. Save and approve persist the exact edited content. Stale revisions are rejected. Saving an edited draft clears approval; approved content remains in revision history. Edits in browser memory are marked unsaved and require save or approval to persist. No localStorage, clinical logs or patient-identifying URLs are added; opaque artifact UUIDs are still sensitive access-log metadata.

Drafts are not indexed into RAG. Approval does not publish, send or index the summary. PDF and sharing controls remain disabled. Patient delivery, care-team sharing and RAG storage policy are deferred.

Partial drafts may be saved. Approval requires nonblank text in every section; undocumented sections must say so explicitly.

## Setup and validation

For a visual preview without Epic, database or login configuration, run `npm run dev` and open `/dev/summary`. It uses the same workspace with an explicitly synthetic fixture. Generation restores sample text; save and approval update in-memory UI state only. Reloading resets changes. The route returns 404 outside `NODE_ENV=development`; its exact proxy exception does not change protection for provider routes. Never add real patient information to this fixture.

Apply `20261124003753_epic_artifact_workspace.sql` through the normal migration workflow. Provision an approved sandbox registration and connection using privileged administrative tooling; set `EPIC_CONNECTION_ID` to that connection. Existing Epic credentials must match its app registration. Set `ARTIFACT_ENCRYPTION_KEY` and the existing service-role key on the server only. Configure Ollama locally or the already-supported Anthropic provider for generation. Do not send real PHI to hosted providers without the required organizational agreements and controls.

Run `npm run test:epic`, `npm run test:artifacts`, `npm run test:db`, `npm run lint`, `npx tsc --noEmit`, and `npm run build`. Database coverage is `12_visit_artifacts.test.sql`. With a configured sandbox, launch while signed out, log in, import, generate, edit, save, reload, approve and verify revision handling. Try another staff account, remove membership, disable the connection and disable the registration; each must deny subsequent access. Inspect incomplete imports and missing encounters. Configure hosting/proxy logs to redact OAuth query strings and clinical launch paths. Never log cookies, launch parameters, access tokens, plaintext artifacts or prompts.

Original November implementation verification: production build, TypeScript and targeted ESLint passed; 27 Epic tests, four artifact unit tests and 66 RAG regression tests passed. At that time Docker was not running and the artifact migration/database assertions were unexecuted. The December 10 local run above supersedes that limitation: all database tests now pass, including the 16 artifact assertions after correcting the outdated fixture column. Live Epic/model acceptance and browser visual QA still have not been performed in this validation pass. Independent correctness and security agents reviewed the changes and fixes; named code-review/security-review skills were unavailable. The remaining authorization-to-insert race requires a reviewed transactional import design, not an application-only recheck. No deployment or hosted database changes were made.

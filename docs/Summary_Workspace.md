# Epic artifacts and summary workspace

Implemented November 23, 2026. This is a sandbox workflow, not production clinical deployment readiness.

## Burst 3B canonical imports

The [approved transaction](Epic_Database_Architecture_Review.md#burst-3b-transactional-import) uses `import_epic_artifact_v2` with the authorization and signing-key setup below. The encrypted session retains a random occurrence ID for each successful pull. Refresh pre-upgrade sessions or relaunch before importing. Each retry gets a fresh signed request. The server signs the exact bounded JSON envelope, including demographic ciphertext and a snapshot hash. The database rejects v1 callers and any missing or mismatched key policy. Legacy workspaces remain readable under their original policies.

### Local key provisioning

Use a secret manager and protected administrator connection as described below. The example environment leaves every new setting blank. Tests generate ephemeral keys and remove only their own fixtures. Local validation does not provision lasting keys.

- Set `EPIC_DEMOGRAPHICS_KEY` to a dedicated random 32-byte hex key and `EPIC_DEMOGRAPHICS_VERSION` to its positive decimal version. Archive each version securely for recovery. AES-GCM binds ciphertext to the organization, candidate patient UUID and version. Existing demographics remain unchanged.
- Set server-only `EPIC_IMPORT_DIGEST_KEYS` to a JSON object indexed by one or two positive decimal versions (up to nine digits, no leading zero). Each value has separate `lookup` and `content` fields, each a fresh random 32-byte hex key. Keep all keys distinct from each other and from signing and artifact encryption. Never publish the ring or use a public environment variable.
- For the verified source, provision one row in `private.import_key_policy` with its organization and connection IDs. The `fingerprints` object maps each version string to the lowercase SHA-256 hex of UTF-8 compact JSON for the array `["jaycare.import", versionString, lowercaseLookupHex, lowercaseContentHex]`. Derive these locally from trusted key material. Keep keys out of SQL, logs and diagnostics. The highest active version is used for writes.
- Coordinate the policy and server cutover during a write pause. Add a higher version alongside the old pair. Both versions must match before any import or replay. Matching mappings and matching ledger entries migrate in place. Verify every remaining historical digest under controlled maintenance before removing the old pair. The guard blocks retirement while old rows remain. A bulk migration or backfill requires separate review. To suspend imports, revoke authenticated execute on v2 and retain all data and keys. Leave v1 disabled.

## MVP backfill decision and sandbox acceptance

The MVP defers historical backfill. The local inventory at the Burst 3B checkpoint (`3274f94`) found zero artifacts, zero artifact revisions, and zero partially linked or unlinked artifacts. The single legacy summary matched the synthetic seed on organization, patient, visit, delivery channel and content after newline normalization. The earlier upgrade rehearsal used one seeded artifact with two revisions. Its counts describe the rehearsal. This inventory covers the local database only.

Keep existing records in place. A fresh authorized pull uses the Burst 3B writer. The original workspace remains the record of the provider's edits and approval. Reopen backfill only if an identified historical workspace needs a canonical link. Any future proposal must verify the organization, source, patient and encounter unambiguously and demonstrate preservation of ownership, evidence, summary content, revision history and approval metadata before a write.

### Synthetic sandbox acceptance at the local checkpoint

Use a dedicated local organization and verified Epic non-production registration. Check the application process targets loopback Supabase before starting a SMART launch. Use only Epic-designated synthetic patients and a specifically approved generation destination. Record counts and outcomes without identifiers, clinical content or launch parameters.

| Scenario | Live result | Evidence needed to pass |
| --- | --- | --- |
| Launch and import | Epic returned an authorization code to the local callback. Epic rejected client authentication during token exchange. Encounter import and the patient-only case remain open. | Sign in from a signed-out launch. Import one encounter into a workspace with complete canonical links. A separate patient-only launch creates no artifact. |
| Review and approve | Loopback model approved. Live encounter and provider review pending. | Generate, edit, save, reload, approve and reopen. Verify exact edit persistence, draft and approved history, stale-save rejection and preservation of the legacy summary. |
| Repeat import | Pending encounter | Replay the same pull, then refresh and import unchanged evidence. Both resolve to the same owner's workspace with its approval and revision count intact. |
| Changed evidence | Pending a controlled second evidence version for the same synthetic encounter | A fresh pull creates an unapproved workspace on the same canonical visit and preserves the earlier approved revision. Record any sandbox fixture limitation explicitly. |
| Privacy and revocation | Both local staff accounts verified. Epic imports and revocation pending. | A peer cannot read the first workspace and receives a separate workspace on the same canonical visit. Disabling the test connection denies subsequent reads, saves and imports. Verify approval creates no release or retrieval copy. |

Local preflight generated five independent keys, verified decryption under the same Windows account and checked the signing-key copy in local Vault. Both synthetic staff accounts signed in through loopback and have distinct memberships in the dedicated local organization. The original legacy summary still matched its synthetic seed after provisioning and transaction tests.

Epic's public sandbox SMART discovery endpoint responded. After owner confirmation and private credential handoff, the dedicated local organization received an active sandbox connection and a source-specific digest policy in one transaction. The isolated runtime uses `http://localhost:3000/ehr/callback`, loopback Supabase and the approved model. Both synthetic staff accounts authenticated and reached the import form. Live encounter context remains unverified.

After an earlier authorization error, a signed-in local check verified the sandbox authorization endpoint, callback, configured client, code response type and sandbox audience. A subsequent live launch reached the correct callback with an authorization code and passed JayCare's state check. Epic's token endpoint returned HTTP 400 with `invalid_client` for `client_secret_post`. This attempt stopped before an Epic visit session or artifact was created. A fresh launch from the isolated runtime using the advertised HTTP Basic method also reached the token endpoint and returned HTTP 401 with `invalid_client`. Neither method produced an access token. The portal shows a sandbox secret hash on file. Whether the saved local secret matches the active non-production credential remains unverified. Pause launches until the registration owner verifies the credential.

Direct signed-out access to `/ehr/import` previously returned HTTP 500. The page now redirects a missing staff session to ordinary login. A signed-out SMART launch retains its separate Epic continuation. Loopback HTTP checks verified both redirects and both staff accounts' authorized access to the form. These checks created no artifact. All 35 Epic and artifact regression tests, TypeScript and targeted lint passed. Independent correctness and privacy reviews cleared the change.

For synthetic acceptance, the owner approved Ollama at `http://127.0.0.1:11434/api/chat` with model `qwen2.5:7b-instruct`. This approval applies only to that destination and this exercise. The dedicated local model service binds to loopback. Initial generation attempts failed during startup, including one that reached the application's 60-second limit. After an empty request preloaded the model, an in-memory synthetic encounter passed through the application's prompt builder, generation adapter and six-section summary validator. Preload before the browser run. Provider review, save and approval still require the live exercise.

The Epic suite passed 29 tests, the artifact suite passed six, the local database suite passed 493 assertions across 14 files, and all 16 synthetic transaction scenarios passed. All five live browser scenarios remain open.

## Burst 2 transactional import

The import action reads the encrypted Epic session using its HttpOnly cookie. The server checks the session's original provider, organization, connection, patient and encounter against the authenticated user and snapshot. It encrypts the snapshot and submits a signed request using the provider's authenticated Supabase client. The database derives the owner from `auth.uid()`. The signature binds the owner, organization, connection, candidate artifact ID, occurrence and versioned evidence fields, client, canonical sandbox issuer, ciphertext digest, expiry and signing-key ID. Requests expire within 60 seconds and at or before Epic session expiry. The ciphertext limit per new import is 16 MiB. Oversize imports fail in full.

Postgres locks the connection, registration and membership rows in that order with `FOR SHARE`, validates current approval and the `admin` or `member` membership, then inserts or returns the authorized duplicate. An import ordered before revocation may finish. Revocation ordered first denies both fresh and duplicate requests. A final expiry check rolls back an import that waited too long. A validated composite foreign key enforces connection/organization equality, including for privileged maintenance. Direct service-role artifact inserts are revoked. Existing owner-only reads, revision history, and onboarding continue to use the baseline model.

### Local signing-key setup and rotation

Use a dedicated random 32-byte key encoded as 64 hex characters. Choose a version ID of 1–48 lowercase letters, digits, underscores or hyphens. Provision the secret through an administrator-controlled secret manager to both the server-only `EPIC_IMPORT_SIGNING_KEY` setting and a Supabase Vault secret named `jaycare.epic.import.<id>`. Set `EPIC_IMPORT_KEY_ID` to that ID. Use secure secret input or bound parameters on a protected administrator connection with parameter logging disabled. Keep keys, RPC bodies and authorization headers out of command history, logs, migrations and client configuration. Vault stores the database copy encrypted. Database administrators and credentials with Vault decryption privileges, including the local service role, are trusted secret custodians. Browser roles have no Vault access.

For rotation, provision a fresh key under a new Vault name, switch all server instances to the new ID and secret, then retire the old Vault entry after all instances have switched and 60 seconds have elapsed. For suspected compromise, retire the affected entry immediately and rotate the server configuration. Missing or retired keys reject new proof verifications. Rotation requires no artifact rewrite. The integration suite creates a random, test-only key for its run and removes it with its synthetic fixtures. Run `npm run test:db -- --local` and `npm run test:epic:transactions` with the local JayCare database container running.

Local Burst 2 validation passed 447 pgTAP assertions, nine transactional scenarios, 129 unit tests, six provider integration tests, TypeScript, targeted ESLint and a production build. The upgrade rehearsal preserved one seeded artifact and its two summary revisions. Full lint reports 14 pre-existing navigation errors on the privacy page. The import tests use synthetic data and temporary Vault keys. Live Epic browser acceptance remains outstanding.

**December 10, 2026 local validation (historical):** Existing Epic migrations are now applied to the preserved local database. All 436 pgTAP assertions, 126 application unit tests (including six artifact tests), six provider integration tests, TypeScript, targeted ESLint and production build passed. Full lint still reports 14 existing navigation errors in `app/privacy/page.tsx`. No deployment, remote database changes or reset were performed. See [Epic database architecture review](Epic_Database_Architecture_Review.md) for the verified catalog inventory, unresolved import authorization race and proposed patient/visit integration. No proposed relationships or new migrations have been implemented.

## Flow and access

Epic launch -> JayCare sign-in if needed -> active configured Epic connection check -> SMART authorization -> explicit import -> encrypted saved artifact -> provider summary workspace.

The initial deployment supports one server-configured `EPIC_CONNECTION_ID`. An administrator must provision and independently verify its organization association, app registration and sandbox FHIR endpoint before activating it. A URL or issuer alone is not evidence of organization ownership. There is no connection-provisioning UI or Epic clinician SSO mapping in this change.

This initial sandbox flow assumes a top-level browser window, not an embedded EHR iframe. Existing frame restrictions are retained. Embedded launches require a separately verified framing and browser-cookie design.

`authorized_epic_connection` checks current staff membership, connection approval/activity, app client ID, sandbox environment, exact sandbox endpoint and registration revocation. Sealed OAuth state binds the launch to that staff UUID, organization and connection. Callback and clinical session reads recheck this binding. Pre-login launch context is encrypted in a ten-minute HttpOnly cookie. Login accepts only the fixed `next=epic` continuation, not arbitrary redirect URLs. Old unbound Epic sessions require a fresh launch.

Artifacts are private to the importing provider. Membership alone, organization admin status and internal JayCare admin status do not confer artifact access. Database RLS independently checks ownership, current organization membership, active approved connection and active registration. Disabled connections, disabled registrations and removed membership prevent subsequent reads and writes. Already loaded browser data cannot be recalled.

## Artifact data and lifecycle

`visit_artifacts` holds immutable encrypted snapshots, canonical links for v2 imports, ownership, the occurrence-based import key, encrypted current summary, revision and approval metadata. Only encounter-scoped pulls qualify. Imported identities remain hidden from general staff queries.

Each occurrence resolves to its original artifact. A new pull with unchanged normalized content returns the latest artifact for that owner and visit. Changed evidence creates a separate unapproved workspace, including a change back to earlier evidence. Historical summaries stay with their original artifacts. The private ledger stores keyed digests and references without copying summary content.

Snapshots and summaries use AES-256-GCM with separate authenticated context labels. `ARTIFACT_ENCRYPTION_KEY` is a separate server-only random 32-byte key represented as 64 hex characters. Back it up securely; rotation without a migration makes old artifacts unreadable. Ciphertexts are stored in Postgres; tokens and credentials never enter artifacts. There is no automatic retention/deletion policy yet. Define retention, key management and operational access policies before real PHI deployment.

The service-role client handles encrypted Epic sessions and the backend-only summary-save RPC. Imports use the authenticated transactional RPC described above. User identity and access are verified using the signed-in client before those operations. Normal artifact reads use the signed-in RLS-enforced client. Browser roles cannot insert artifacts, update them directly or call the summary-save RPC. The RPC rechecks actor ownership, membership and connection/registration activity transactionally, locks the artifact, checks the expected revision, writes history and updates approval together.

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

Validation: before changes, 99 relevant artifact/Epic/RAG tests passed; after changes the same suites plus three privacy tests passed (102 total). The broader application unit suite passed all 129 tests, including provider/onboarding regressions and excluding database integration. TypeScript and targeted ESLint passed. Synthetic fixtures and mocked AI requests exclusively; no live model or production access. Independent correctness/security reviews found ID/clinical-value collisions, unknown-extension evidence loss and unsafe invalid-URL errors; all were corrected and re-reviewed with no remaining blockers. Named review skills were unavailable, so two independent agents reviewed the actual implementation directly. No database reset, migration, deployment or commit was performed. Burst 2 was implemented subsequently as described above.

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

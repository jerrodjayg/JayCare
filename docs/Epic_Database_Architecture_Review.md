# Epic backend validation and database architecture review

Date: December 10, 2026. Scope: local repository and local Docker Supabase only.

## Burst 3A local schema

[Migration 20261223175556](../supabase/migrations/20261223175556_canonical_ehr_identity_foundation.sql) establishes the following relationships in the approved 3A checkpoint. Validation used local Supabase. The original inventory and proposed ERD below predate this change.

- `patients` and `visits` retain JayCare UUIDs. Their composite foreign key enforces organization and matching `is_imported` status. Existing rows default to legacy. Legacy names, DOB, contact preference, corresponding contact and visit date remain required. Imported patients require a nonempty encrypted envelope and positive key version. They exclude plaintext demographics, contact preferences and raw external IDs. Imported visits allow an unknown date and exclude raw external IDs and summary titles. Existing date checks still apply when populated.
- `private.patient_ehr_identities` binds a protected patient to an organization and a verified connection. The composite FK pins its configured FHIR base URL while allowing connection disablement. The connection UUID scopes identity. A shared URL never links clinics. `private.visit_ehr_identities` references that exact patient mapping and the canonical visit for the same patient. Each mapping table enforces a unique 32-byte lookup digest per organization, connection and key version. The writer must later coordinate active versions to prevent duplicates across rotation. Neither table stores a second copy of the raw external ID.
- `visit_artifacts` accepts either three nulls or a matching patient, visit and source encounter mapping (`visit_identity_id`). Existing rows remain unlinked. The Burst 2 RPC, encrypted evidence, owner policies, approval and history are preserved. This migration performs no matching or backfill.
- Mappings have RLS enabled and no application-role grants. Restrictive policies exclude imported rows from direct authenticated canonical reads and writes, including by the creator or an organization admin. Sources, summaries, chunks and conversations also require a visible visit. Authorized owners still use their artifact workspace. A future identity reader requires a separate access decision.

### Local checks

The populated upgrade rehearsal compared legacy rows, artifacts and revision history before rolling back, including a synthetic draft and approval. The local upgrade then passed 489 assertions across 14 pgTAP suites, including [identity isolation](../supabase/tests/database/14_canonical_identity.test.sql), 156 application tests, nine transactional scenarios, six provider integration tests, both evidence replays, TypeScript and a local production build. Full lint still reports 14 existing privacy-page navigation errors. Independent review identified the source-retargeting risk. The final review verified the source FK and revocation behavior. Legacy reconciliation and new reader access remain pending.

## Burst 3B transactional import

**Approved and implemented locally.** [Migration 20261225185203](../supabase/migrations/20261225185203_transactional_canonical_import.sql) implements the versioned cutover, private occurrence ledger, latest-content comparison and overlapping-key rotation. See [workspace provisioning](Summary_Workspace.md#local-key-provisioning). Historical reconciliation, new identity readers, patient verification, delivery and RAG integration require separate approval.

1. **Prepare outside the transaction.** In the server-only import service, compare the authenticated binding, encrypted session, encounter subject and normalized patient and encounter IDs. Reject missing or contradictory identity. Generate a stable occurrence UUID per successful pull and retain it in the sealed session across retries. Compute separate patient and encounter HMACs over the tenant, verified connection, resource type and exact source ID. Encrypt minimal demographics against the candidate patient UUID and tenant. Keep partial dates in evidence and use a null canonical date when the start date is partial, invalid or future.
2. **Version the signed contract.** Extend the signer and bounded RPC together. Bind the authenticated context, snapshot digest, client, issuer, expiry, artifact, occurrence, candidate IDs, mapping digests and versions, demographic ciphertext, canonical date, content digest and normalization version. Use separate keys for signing, lookup, encryption and content comparison. Validate lengths, types and complete active key sets before expensive work. Keep the [Burst 2 protections](Summary_Workspace.md#burst-2-transactional-import), including the 60-second maximum capped by session expiry. Require a new proof on retry. Cut over locally in one reviewed migration with the old unlinked writer disabled to prevent downgrade. An incompatible client must fail closed.
3. **Reauthorize every request.** Derive the owner from the signed-in database session. Verify the proof and lock connection, registration and membership in Burst 2 order. Check approval, exact configured source, registration/client, tenant and active admin or member eligibility before returning even a replay. Preserve the private verifier, restricted grants and owner-only artifact policies.
4. **Resolve identities atomically.** Lock the active key configuration, then take transaction-scoped locks for all patient and encounter lookup versions in a deterministic order. Read all active versions and require a single consistent result. Insert missing imported patient and visit rows and mappings under the 3A constraints. Use the locked connection's stored URL for the source FK. If a patient already exists, discard the candidate ciphertext bound to the losing UUID. Reject encounter reparenting, inconsistent aliases and ambiguous key-version results. During rotation, require overlapping lookup versions and a verified mapping migration before retiring a key. Preserve the exact patient mapping referenced by each encounter.
5. **Serialize the owner's workspace.** Add a private occurrence ledger unique by organization, connection, owner and occurrence, referencing the winning artifact in that same scope. Bind each occurrence to its source identity and normalized evidence. After authorization, return the recorded winner for exact retries and reject inconsistent reuse. Under an owner/visit lock compare only the latest version using the [content and replay rules](#link-and-version-artifacts-instead-of-duplicating-visits). Store separate content-key and schema versions and a monotonic sequence. Record unchanged pulls against the existing artifact. Changed evidence, including A → B → A, starts a fresh unapproved artifact. Preserve previous ciphertext, approvals and revisions. A second provider shares canonical IDs only. Require a fresh pull for pre-upgrade sessions lacking an occurrence ID.
6. **Commit as one unit.** Write the exact patient, visit and visit-identity links and occurrence result. Recheck expiry after waits and before return. Return only the authorized artifact UUID. A failed check rolls back every new identity, mapping, occurrence and artifact. Keep safe errors and exclude payloads, identifiers and keys from diagnostics.

**Local acceptance.** A populated upgrade rehearsal preserved the full legacy artifact and two revisions through a draft and approval. Temporarily disabling v2 preserved linked evidence. The [transaction suite](../tests/transactional-import.integration.test.ts) passed 16 scenarios including both revocation orderings, simultaneous first pulls, separate providers, overlapping keys through retirement, ambiguous mappings, shared issuers across tenants, tampering, replay, A → B → A and fault injection at all six inserts. The [application tests](../tests/epic-visit.test.ts) cover missing or conflicting subjects, stable structured evidence, cache retries, date handling and demographic encryption. Ordered clinical arrays remain significant. Pull timestamps and issue arrival order do not affect comparison.

Local checks passed 493 pgTAP assertions, 158 unit tests, six provider integration tests, both synthetic evidence replays, TypeScript, targeted lint and the local production build. Full lint reports the same 14 unrelated privacy-page navigation errors. Independent correctness and security reviews identified subject fallback, UUID spelling, issue ordering, structured dosage serialization and a test trigger syntax error. Fixes passed re-review. Persistent key provisioning and a live Epic browser exercise remain outstanding.

**Rollback boundary.** Suspend new imports while preserving linked rows and history. Never reactivate the unlinked writer over migrated data. Stop for review before Burst 3C.

## Burst 2 implementation update

The transactional import RPC and composite artifact/connection foreign key now supersede the December 10 import-race and tenant-equality findings below. The original findings and migration inventory are retained as the pre-upgrade record. Both new migrations are additive to that history. The validation rehearsal retained the original artifact and both synthetic summary revisions, including approval metadata. Identity mappings and other proposed phases remain deferred. See [transactional import and signing-key operations](Summary_Workspace.md#burst-2-transactional-import).

## Decision summary

For current status see the [engineering decision index](JayCare_Engineering_Context.md#approved-decisions) and the 3A schema above. The diagrams and options below record the original proposal. Phase numbers in this historical review describe design steps and do not correspond to burst numbers.

**December 17, 2026 — Burst 1 AI privacy:** Summary prompt minimization and a mandatory per-request provider/endpoint/model approval gate are now implemented locally. The gate covers hosted embeddings as well as generation, rejects redirects, defaults to no approved network destinations, and sanitizes adapter failures. Unknown clinical dosage extensions block generation instead of losing evidence. This supersedes the earlier prompt-privacy finding below; minimization still leaves potentially protected information. See [workspace privacy controls and setup](Summary_Workspace.md#burst-1-ai-privacy-december-17-2026). None of this implements the proposed identity/schema/import transactions or later architecture phases.

Keep `patients` and `visits` as the canonical organization-scoped clinical identities. Add connection-scoped external identity mappings and link the existing provider-private `visit_artifacts` to those visits. Reuse artifacts as immutable imported evidence plus private drafting workspaces; do not build another patient/visit hierarchy. Do not copy private artifact drafts into the broadly organization-readable `summaries` table.

The December 10 review created no new migration. The following inventory and findings describe that review unless a later update explicitly supersedes them.

## Evidence and validation

The initial working tree contained substantial modified and untracked Epic workspace work. It was preserved; no checkout, clean, stash, reset or history manipulation was performed. In particular, the existing artifact migration was already untracked before this task. Being present and tested locally does not establish that it is committed or deployed.

Docker CLI was installed but the Linux engine was stopped. Starting Docker Desktop brought back the existing `supabase_db_jaycare`, auth, REST and gateway containers and preserved their volumes. The local migration ledger initially ended at `20260823230927`. Applied only the two existing pending migrations with `supabase migration up --local`:

- `20260918202912_epic_visit_sessions.sql`
- `20261124003753_epic_artifact_workspace.sql`

The inventory below was checked against the **running local PostgreSQL catalogs**, including `information_schema.columns`, `pg_constraint`, `pg_indexes`, `pg_policies`, and table grants; it is not solely inferred from documentation. Remote schema parity remains unknown.

| Check | Result | What it establishes / limitation |
| --- | --- | --- |
| Existing database suite, `supabase test db --local` | PASS: 12 files, 436 assertions | Migrations, constraints, RLS, session privileges and artifact summary RPC work against local Postgres |
| All application unit tests, Node test runner over `tests/` and `utils/rag/`, excluding integration file | PASS: 126 tests, 13 suites | Includes 27 Epic tests, six artifact tests including two new regressions, provider/onboarding/RAG regressions; synthetic inputs and mocked upstream requests |
| Existing provider integration suite | PASS: 6 tests | Real local Auth/REST/RLS with existing synthetic fixtures; loopback URL and local public key injected only into child process environment |
| `tsc --noEmit` | PASS | Static type check |
| Full `npm run lint` | FAIL: 14 existing errors | All are `@next/next/no-html-link-for-pages` in `app/privacy/page.tsx`; unrelated page left unchanged |
| Targeted ESLint for Epic/artifacts/workspace and changed test | PASS | No lint findings in reviewed backend/workspace scope |
| `npm run build` | PASS | Next.js 16.2.9 production build; Supabase URL overridden to loopback; no deployment |
| `supabase db advisors --local --type all --level warn --fail-on none` | Two warnings, no reported errors | Multiple permissive staff-profile SELECT policies; `vector` extension in `public`; no advisor-driven migration made |
| Live Epic/model/browser acceptance | NOT RUN | No fresh OAuth launch, live FHIR permissions/data, model clinical-quality evaluation or browser visual QA proven here |

Initial sandbox limitations on child processes and CLI telemetry/log files required running local validation commands outside the sandbox with approval. No credentials were printed or written into reports. Installed Supabase CLI is 2.109.1; it was not upgraded. The installed Next.js data-security and Link guides were read before the code fixes. Current Supabase changelog was consulted; no upgrade was introduced.

### Bugs corrected

1. The artifact pgTAP fixture used `organizations.default_communication_channel`, removed by the August delivery-channel migration. Removed that column/value from the fixture. All 436 assertions now execute successfully.
2. Normalization discarded diagnosis and allergy `clinicalStatus` and `verificationStatus`. Preserved those optional qualifiers through normalized types, summary evidence and provider display, and strengthened generation instructions. A synthetic regression covers resolved/refuted diagnoses and inactive/entered-in-error allergies. Existing saved snapshots cannot recover previously discarded status fields; refresh/reimport deliberately to obtain them. No records are silently filtered or reclassified.
3. Six allowed 12,000-character Unicode sections could exceed the RPC's 200,000-character encrypted-summary cap. Validation now checks serialized UTF-8 bytes, the 28-byte AES-GCM envelope and unpadded base64url length. Oversized edits receive a safe size-specific error before persistence. Regression checks CJK content, JSON escaping and accepted ASCII content. Existing database cap and migration are unchanged.

### Independent review and unresolved findings

Separate correctness and security agents reviewed the implementation and the fixes. Required named `code-review` and `security-review` skills were not installed in the available skill directories; independent reviews were performed without those unavailable workflows.

- **Authorization race on artifact insertion:** access is checked before a service-role INSERT. Membership or connection/registration activity can change between these steps. An artifact can be persisted after revocation, although subsequent RLS reads are denied. A narrow transaction/RPC is the recommended fix; deferred because it requires reviewed database changes. A second application check alone cannot close this race.
- **Independent artifact FKs do not enforce tenant equality:** `organization_id` and `connection_id` separately reference valid rows but have no composite FK requiring the connection's organization to match. The application supplies matching values and RLS checks them, but privileged writers remain trusted. Add a composite constraint in the approved design phase.
- Existing `patients`, `visits`, `summaries` and sources have organization-wide membership access; artifact workspaces have owner-only access. Linking tables must not silently broaden artifact access or expose names in organization-wide lists.
- `summaries` permits authenticated member INSERT/UPDATE, and INSERT does not require `sent_by` to equal the actor. Existing legacy sent metadata is not a trustworthy clinical approval/audit boundary. Tightening it requires a separate approved database change; no delivery is implemented here.
- Current import keys use unkeyed SHA-256 of patient ID, encounter ID and refresh timestamp. Use domain-separated HMACs for proposed identity lookups and future snapshot deduplication. Do not change existing keys without a compatibility/backfill strategy.
- Artifact encryption authenticates artifact UUID and payload kind, but not summary revision. Service-role/browser boundaries prevent ordinary users from rewriting history; a privileged database operator could substitute ciphertext between revisions of the same artifact without GCM detecting the revision mismatch. Revision-bound AAD is future key-envelope work.
- Top-level demographic/ID fields are omitted from model evidence, but clinical free text and preserved raw dosage objects/extensions/references may still contain identifiers. **Prompts are not de-identified.** Treat the entire payload as PHI even with synthetic test coverage.
- Retention, key rotation/recovery, audit events, generation rate limiting and upstream response-size limits are not complete operational controls. Pagination/time limits are implemented; they are not a total byte-size limit.
- No complete local server-action integration test currently spans normalized encounter → artifact insertion → model → save/reload/approve. Unit tests plus database RPC tests cover the components, not that full boundary.
- Advisors' two warnings remain as reported. Missing artifact `approved_by` and history `actor_id` indexes are additional catalog observations, not measured performance failures; consider partial/full FK indexes when designing the migration.

## Migration dependency chain

All 15 repository migrations are now applied locally in filename order. Existing history was inspected before applying anything.

| Migration prefix | Contribution / dependency |
| --- | --- |
| `20260723193527` | Organizations, staff, memberships, original invites, patients; base parent tables |
| `20260724152650` | Visits, visit sources, summaries, patient access; composite patient/visit tenant FKs |
| `20260724160243` | Organization knowledge and document/organization chunks; vector extension |
| `20260724174403` | Conversations, messages, source citations; depends on visits/chunks |
| `20260724181426` | Private membership helpers, browser grants and tenant RLS on core tables |
| `20260803223005` | Organization contact/address columns, staff phone, simplified invite structure; refuses legacy invite rows rather than deleting them |
| `20260808225928` | Adds `summaries.delivery_channel`, migrates old organization preference, removes organization default column |
| `20260809010315` | UUID-only internal administrator authorization, separate from customer membership |
| `20260809034244` | Transactional organization/invite creation and private idempotency ledger |
| `20260810180719` | Invite expiry and atomic membership acceptance functions |
| `20260810210000` | RAG ingestion/retrieval functions and related indexes |
| `20260822172457` | EHR app registrations and organization connections, their constraints/grants/RLS |
| `20260823230927` | Replaces organization-create function to allow optional address line 2 |
| `20260918202912` | Encrypted Epic session table and service-role privileges |
| `20261124003753` | Connection authorization function, artifacts, owner RLS, history, transactional summary-save RPC |

The final migration depends on `private` schema, memberships, EHR registrations/connections and auth users. The separate session table is needed by the application flow even though there is no SQL FK from artifacts to sessions. No migration was edited or regenerated during this task. Do not replay old migrations directly over populated tables or reset valuable data.

## Database inventory before Burst 2

Notation: `?` means nullable; other columns are NOT NULL. UUID `id` defaults to `gen_random_uuid()` unless stated otherwise. All listed `created_at` values default to `now()`. PKs and unique constraints create btree indexes automatically. Text/UUID metadata is sensitive even where it is not encrypted. At-rest infrastructure encryption is separate from the application encryption described here.

### organizations

Purpose: customer tenant, not a patient chart or Epic identity.

- Columns: `id uuid`, `name text`, `organization_type text`, `created_at timestamptz`; nullable `company_phone`, `address_line_1`, `address_line_2`, `city`, `state`, `postal_code`, `country` (all text).
- PK/index: `organizations_pkey(id)`. No other unique constraint, secondary index or FK on this table. Name is not globally unique.
- Checks: nonblank name; type in hospital/clinic/urgent_care/private_practice/other. Address and phone are nullable database fields even though the internal onboarding action requires most of them.
- RLS/grants: authenticated SELECT for members via `private.is_organization_member(id)`; no direct authenticated INSERT/UPDATE/DELETE. Internal organization creation uses a specifically authorized function. Internal admin membership alone does not satisfy customer clinical RLS.
- Storage: plaintext organization name/contact/address; no patient data or Epic secrets should be written here. Removed `default_communication_channel` is not a current column.

### staff_profiles (the current provider/staff representation)

Purpose: staff account profile. There is **no separate `providers` table**, professional credential verification, NPI model, or Epic clinician identity mapping.

- Columns: `user_id uuid` (no generated default), `first_name text`, `last_name text`, `created_at timestamptz`, `phone_number text?`. Old `job_title` was removed.
- PK/index: `staff_profiles_pkey(user_id)`. FK `user_id → auth.users.id ON DELETE CASCADE`; no secondary indexes or additional unique constraints. Names must be nonblank.
- RLS: own profile SELECT, coworker SELECT when sharing an organization, own INSERT and UPDATE only. Customer staff and internal administrators are distinct authorization concepts.
- Storage: plaintext staff PII. Supabase Auth holds login/session credentials separately; no Epic tokens belong in profiles.

### organization_members

Purpose: staff-to-tenant authorization relation.

- Columns: `organization_id uuid`, `user_id uuid`, `membership_role text`, `created_at timestamptz`.
- PK: `(organization_id,user_id)` prevents duplicate memberships. FKs: organization → organizations, user → staff_profiles, both ON DELETE CASCADE. Role CHECK allows admin/member.
- Indexes: PK btree plus `organization_members_user_id_organization_id_idx(user_id,organization_id)` for the reverse lookup.
- RLS: authenticated member SELECT within their organizations; no browser direct lifecycle writes. Approved onboarding functions create memberships. Removing membership revokes subsequent protected reads.
- Storage: unencrypted relationship/role metadata, still sensitive. `admin` does not mean a licensed provider or automatic artifact access.

### patients

Purpose: canonical organization-scoped patient row for the existing visit subsystem; **not currently populated by Epic import**.

- Columns: `id uuid`, `organization_id uuid`, `external_patient_id text?`, `first_name text`, `last_name text`, `date_of_birth date`, `phone_number text?`, `email text?`, `preferred_language text?`, `communication_preference text`, `created_at timestamptz`.
- PK: `id`. FK: organization → organizations ON DELETE RESTRICT. Unique `(organization_id,id)` supports tenant-composite references. Partial unique btree `(organization_id,external_patient_id) WHERE external_patient_id IS NOT NULL` prevents duplicate nonnull external IDs only within one organization. No connection/issuer namespace exists.
- Checks: nonblank names and nonnull optional text; birth date not in future; communication preference sms/email/both, with corresponding contact fields required. **There is no unknown/no-contact preference today.** This blocks honest minimal Epic patient creation when phone/email is absent; do not fabricate contacts or consent.
- Indexes: PK, tenant/id unique, partial tenant/external ID unique; no standalone contact/name search indexes.
- RLS: organization members may SELECT/INSERT/UPDATE all organization patients. No browser DELETE. This is broader than artifact ownership.
- Storage: names, DOB, contact details, language, external identifier and preference are plaintext PHI. Application field encryption is not implemented here.

### visits

Purpose: canonical visit under a patient and tenant for existing documents, summaries and conversations; **not currently populated by Epic import**.

- Columns: `id uuid`, `organization_id uuid`, `patient_id uuid`, `created_by uuid`, `external_visit_id text?`, `visit_date date`, `summary_title text?`, `created_at timestamptz`.
- PK: `id`. Unique `(organization_id,id)` and `(organization_id,patient_id,id)`. Partial unique `(organization_id,external_visit_id)` for nonnull IDs. No connection-scoped encounter identity.
- FKs: `(organization_id,patient_id) → patients(organization_id,id)` RESTRICT; `created_by → staff_profiles.user_id` RESTRICT. The creator FK does not itself require current membership in the visit organization.
- Checks: optional external ID/title nonblank; visit_date not future. Date is mandatory and loses FHIR time/precision/timezone if used alone. Import needs an explicit missing/partial-date policy rather than today's date as a fallback.
- Indexes: PK and both composite unique indexes; partial external-ID unique; `(organization_id,patient_id,visit_date DESC)`; `created_by`.
- RLS: organization-member SELECT/INSERT/UPDATE; INSERT requires creator=auth.uid(); UPDATE does not freeze creator, tenant or patient identity. Broad legacy writes must be considered before treating imported identity links as immutable.
- Storage: dates, titles and external encounter IDs are plaintext encounter-related PHI/metadata.

### ehr_app_registrations

Purpose: JayCare vendor application registration shared across customer connections; not a clinic identity namespace.

- Columns: `id uuid`, `vendor text`, `environment text`, `client_id text`, `created_by uuid`, `created_at timestamptz`, `disabled_at timestamptz?`.
- PK `id`; unique `(vendor,environment,client_id)`; FK creator → auth.users RESTRICT. Vendor/client ID must be trimmed/nonblank; environment sandbox/production. Uniqueness is case-sensitive; application vendor matching uses lower-case comparison.
- Indexes: PK, vendor/environment/client unique, created_by.
- RLS enabled, no browser policies or privileges; direct service_role grants explicitly revoked by its creation migration. Definer authorization functions read it under a restricted API boundary.
- Storage: plaintext nonsecret application metadata. Client ID is not a client secret. Never add tokens, private keys, credentials, credential references or PHI here.

### ehr_connections

Purpose: one organization’s approved use of a vendor registration and FHIR endpoint, with independent lifecycle.

- Columns: `id uuid`, `organization_id uuid`, `app_registration_id uuid`, `display_name text`, `fhir_base_url text`, `status text DEFAULT 'pending'`, `created_by uuid`, `created_at timestamptz`; nullable `approved_by uuid`, `approved_at timestamptz`, `disabled_by uuid`, `disabled_at timestamptz`.
- PK `id`; unique `(organization_id,app_registration_id,fhir_base_url)`; FKs organization → organizations, registration → ehr_app_registrations, all actor UUIDs → auth.users; all RESTRICT.
- Checks: trimmed/nonblank label/URL; pending/active/disabled status; actor/time pairs; pending has neither approval nor disable fields, active requires approval and no disable fields, disabled requires disable actor/time. URL CHECK is not endpoint/tenant verification.
- Indexes: PK, composite unique, organization_id, registration_id, `(organization_id,status)`, created_by, partial approved_by and disabled_by where nonnull.
- RLS/grants: organization-member SELECT; no browser writes or direct service_role table grants. Lifecycle provisioning is privileged administration, without a UI in this implementation.
- Storage: plaintext connection metadata, no PHI/secrets. Shared FHIR endpoints do not prove shared organization, and registration rotation must not accidentally create a new patient identity namespace.

### epic_visit_sessions

Purpose: short-lived encrypted SMART token/context and optional cached normalized visit. Operational session state, not the permanent patient/visit record.

- Columns: `id_hash text`, `encrypted_payload text`, `expires_at timestamptz`, `lock_id uuid?`, `lock_until timestamptz DEFAULT '-infinity'`.
- PK/index: `id_hash`; CHECK 64 lower-case hex characters. Secondary expiry index. No FK, extra unique constraint, organization/provider plaintext column, created_at or token column.
- RLS enabled, no browser grants/policies. Service-role SELECT/INSERT/UPDATE/DELETE is explicit. Local catalogs also retain default REFERENCES/TRIGGER/TRUNCATE service-role privileges; those are not browser privileges and are not used by application code.
- Payload: access token, issuer, patient/encounter context, binding and snapshot encrypted with AES-256-GCM. HKDF key derived from Epic client secret with app/redirect context; AAD is session hash. Only hash of random 32-byte cookie is stored; cookie is HttpOnly/SameSite=Lax/Secure in production.
- Lifetime capped at token expiry or one hour, five minutes when expiry absent; no stored refresh token. Expired rows denied immediately and cleaned on later launches, not by a retention job. 60-second DB lease serializes pulls; 45-second FHIR network deadline bounds a pull.

### visit_artifacts

Purpose: provider-private immutable normalized encounter snapshot and mutable current summary/revision/approval. It is currently a separate island from patients/visits.

- Columns: `id uuid`, `organization_id uuid`, `connection_id uuid`, `owner_id uuid`, `import_key text`, `encrypted_snapshot text`, `encrypted_summary text?`, `revision integer DEFAULT 0`, `approved_at timestamptz?`, `approved_by uuid?`, `created_at timestamptz`.
- PK `id`; unique `(owner_id,connection_id,import_key)`. FKs organization → organizations, connection → ehr_connections, owner/approver → auth.users, default NO ACTION. No patient_id/visit_id, no composite organization/connection FK, no revision>=0 CHECK. Ciphertext is not schema-validated by SQL.
- Checks: approval actor/time must both be null or both present; approved row requires summary ciphertext. These checks do not validate clinical content or provider credentials.
- Indexes: PK, duplicate unique, `(owner_id,created_at DESC)`, connection_id, organization_id. approved_by FK currently lacks a dedicated index.
- RLS: authenticated SELECT only when `private.can_read_artifact` confirms owner=auth.uid(), current membership, matching connection organization, active approved connection, and non-disabled registration. Coworkers, organization admins and internal admins get no owner bypass. No authenticated INSERT/UPDATE/DELETE or privileged-save RPC execution.
- Service role: explicit SELECT/INSERT; summary UPDATE happens through definer RPC, not direct browser updates. Catalog also has default REFERENCES/TRIGGER/TRUNCATE privileges; minimize these in a later grants review if not needed.
- Storage: normalized clinical snapshot and sectioned summary are encrypted with separate AAD labels (`snapshot:<uuid>` / `summary:<uuid>`) under the artifact key. Owner, organization, connection, times, revision and hash are plaintext sensitive metadata. No Epic tokens enter artifacts. Snapshot immutability is an application/grant invariant, not an owner-proof SQL immutability trigger.

### artifact_summary_history

Purpose: immutable-by-API history of saved/approved summary revisions, each tied to the artifact's immutable evidence.

- Columns: `artifact_id uuid`, `revision integer`, `encrypted_summary text`, `approved_at timestamptz?`, `actor_id uuid`, `created_at timestamptz`.
- Composite PK/index `(artifact_id,revision)`; FKs artifact → visit_artifacts and actor → auth.users, default NO ACTION. No other indexes, unique constraints, positivity checks or approval actor column; actor is the saving/approving user. actor_id FK lacks a dedicated index.
- RLS: authenticated SELECT through an EXISTS against an artifact the user can read. No direct browser writes. Backend save RPC inserts history in its own transaction; ordinary service-role DML SELECT/INSERT is not granted here in the inspected local catalog.
- Storage: encrypted summary, plaintext audit UUIDs/revision/approval/save timestamps. No separate history browsing UI was implemented. This is revision history, not a comprehensive access/clinical audit log.

### summaries (existing legacy summary table)

Purpose: one current plain-text summary per canonical visit, consumed by provider document views and existing RAG ingestion helpers. It is not the artifact draft store.

- Columns: `id uuid`, `organization_id uuid`, `patient_id uuid`, `visit_id uuid`, `content text`, `generated_at timestamptz DEFAULT now()`, `sent_by uuid?`, `sent_at timestamptz?`, `delivery_channel text DEFAULT 'sms'`.
- PK `id`; unique visit_id. Composite FK `(organization_id,patient_id,visit_id) → visits(organization_id,patient_id,id)` CASCADE; sent_by → staff_profiles RESTRICT.
- Checks: nonblank content; sent actor/time both null or both present; sent_at>=generated_at; channel sms/email/both. No approved_at, revision, artifact/evidence link or history relation.
- Indexes: PK, visit_id unique, `(organization_id,patient_id,generated_at DESC)`, `(organization_id,patient_id,visit_id)`, sent_by.
- RLS/grants: organization-member SELECT/INSERT/UPDATE; UPDATE sent_by must be null or the current user. INSERT has only membership check. No provider-private ownership policy or independent approval boundary. No direct browser DELETE.
- Storage: plaintext clinical summary and encounter metadata. `delivery_channel` is schema metadata, not proof of an implemented sending feature. Existing `ingestVisitSummary` explicitly mirrors content to plaintext `visit_sources` and chunks; it is not invoked by artifact approval.

### Adjacent existing tables affecting the design

`visit_sources` belongs to `(organization,patient,visit)` via composite FK and contains plaintext `source_text`; it has source type and creation timestamp, with visit/time and tenant/patient/visit indexes. `document_chunks`, conversations and citation relations are already attached to canonical visits. Do not repurpose source text as a second copy of encrypted Epic snapshots or call ingestion as a side effect of import/approval. `patient_access` is a hashed-token schema with no direct browser table privileges; it does not establish a shipped portal. `internal_admins` is UUID-only administrative authorization and grants no customer clinical ownership by itself.

## Epic import trace before Burst 2

For the current authorization and write path, see [Burst 2 transactional import](Summary_Workspace.md#burst-2-transactional-import). Future identity work must retain its authenticated caller, signed request and locked authorization checks.

1. Epic launches `/ehr/launch` with `iss` and `launch`. The exact sandbox issuer, callback origin, launch syntax and endpoint discovery are validated. If signed out, encrypted ten-minute pending context is stored in an HttpOnly cookie and the user follows the fixed `next=epic` login continuation.
2. `requireEpicAccess()` validates the Supabase user and calls `authorized_epic_connection` for the single server-configured `EPIC_CONNECTION_ID`. The SQL checks membership, approved active connection, sandbox Epic registration, matching client ID/endpoint and registration activity. No Epic clinician-to-JayCare account assertion is implemented.
3. SMART authorization uses state, PKCE and confidential client authentication. Sealed transaction context binds user UUID, organization UUID and connection UUID. Callback rechecks the binding, exchanges the code and creates `epic_visit_sessions` with encrypted token/context. It redirects to `/ehr/import`, stripping OAuth query parameters.
4. User explicitly submits import. Server action reads the opaque session cookie and calls `getJayCareVisit`. Session load rechecks membership/connection binding and expiry. A cached visit returns without FHIR calls; otherwise a database lease serializes retrieval.
5. `fetchVisitResources` reads the launched Patient and Encounter and validates the encounter's patient. Searches use patient and encounter filters and responses are checked locally. Allergies are explicitly patient-level. Result/referral references are followed within allowed resource URLs; optional failures become issues. No encounter is guessed. Patient-only context is not importable.
6. `normalizeVisit` creates the `JayCareVisit` DTO, preserving available clinical values/statuses, source precision, doses and warnings. Narrative HTML/binaries are not downloaded/rendered. New diagnosis/allergy status preservation applies to future snapshots. Reasons remain text labels and are not a comprehensive FHIR provenance model.
7. Session token+snapshot are encrypted back into the session row. A successful manual refresh replaces only the session snapshot and retains original pulledAt; failed unavailable/incomplete refresh keeps the older snapshot. GET is cached; refresh is explicit same-origin POST; no offline/background sync.
8. `importArtifact` rechecks access and requires encounter scope/id. SHA-256 key is currently JSON([patient ID, encounter ID, lastRefreshedAt]), with provider/connection in the unique constraint. A visible duplicate returns its UUID. Otherwise a fresh UUID binds encrypted snapshot AAD and a service-role INSERT persists it. A concurrent unique conflict is resolved with an RLS-scoped lookup. Patient/visit tables are untouched. Revocation-to-insert race remains as noted.
9. Provider workspace reads through signed-in RLS, decrypts on the server and passes authorized evidence to the browser. Generation uses a bounded prompt and configured Ollama/Anthropic adapter, validates six JSON sections and rechecks access after the model request. It does not save automatically.
10. Save/approve validates content, expected revision and approval intent. Backend-only `save_artifact_summary` rechecks owner/membership/active connection/registration, locks artifact, rejects stale revision, updates current encrypted summary and inserts history atomically. Draft save clears approval; approval requires nonblank sections at the app boundary. SQL trusts the validated encrypted payload supplied by the backend.

**Present outcomes:** repeated exact session snapshot → same provider's artifact; refreshed snapshot timestamp → new artifact even if clinical contents are unchanged; new provider → separate artifact; new launch → new session and normally new timestamp/artifact. None creates a canonical patient/visit, publishes a summary, writes back to Epic, or feeds RAG.

## Proposed architecture: options and recommendation

### Alternatives

| Approach | Benefit | Cost / risk | Recommendation |
| --- | --- | --- | --- |
| Put connection_id and external ID directly on patients/visits | Fewest tables for one source | One identity per canonical row; difficult multi-connection linking/credential rotation; plaintext IDs unless supplemented; future schema reversal likely | Viable only if permanently single-source; not recommended for the stated integration goal |
| Canonical patients/visits plus external identity mappings; reuse artifacts | Preserves current clinical relationships and owner-private drafts; explicit namespace/uniqueness; supports verified links without demographic merges | Two mapping relations, encryption/read adapters and a transactional import function need review | **Recommended** |
| Replace canonical tables with a new Epic-only chart hierarchy | Simple greenfield isolation | Duplicates patient/visit concepts, breaks existing sources/chat/summary relationships, expensive migration | Reject |

Do not flatten every FHIR clinical resource into new diagnoses/medications/results tables as part of this integration milestone. The encrypted immutable snapshot remains the clinical evidence source; canonical patients/visits provide identity and relationships.

### Identity scope and constraints (proposed, not applied)

Use an organization-scoped canonical patient UUID. The same human at different organizations remains separate by default. Never auto-merge by name, DOB, email, phone or unscoped MRN. Cross-organization identity sharing requires a separate legal/product/access design.

Add `patient_ehr_identities` with candidate columns `id`, `organization_id`, `connection_id`, `patient_id`, `external_id_hmac`, `encrypted_external_id`, `lookup_key_version`, `encryption_key_version`, `created_at`. Unique `(organization_id,connection_id,lookup_key_version,external_id_hmac)` resolves a FHIR Patient logical ID within its verified source namespace. Composite FKs require both connection and canonical patient to belong to that organization. Index the patient FK and all FK-leading column combinations not covered by uniqueness. External-ID HMACs/ ciphertext are backend-only; ordinary staff need opaque canonical UUIDs, not lookup digests.

Add `visit_ehr_identities` with analogous identity fields plus `visit_id` and `patient_id`. Unique source-scoped encounter HMAC maps Epic `Encounter.id` to exactly one canonical visit; it must resolve to the same canonical patient as the launch Patient mapping. A composite FK `(organization_id,patient_id,visit_id)` uses the existing visit uniqueness. If the encounter already maps to a different patient, stop and report a safe identity-conflict error; do not reparent automatically.

The initial identity namespace is the **stable verified connection UUID**. A connection's issuer/tenant ownership cannot be edited in place after identities exist; changing the underlying EHR source needs a reviewed namespace migration. Replacing application credentials/registration for the same verified source should preserve connection identity. Two connections that may represent the same Epic source are conservatively separate until an administrator verifies an alias/link; identical public sandbox endpoints alone never justify linking. A later explicit shared source-namespace entity is preferable if multiple registrations/connections routinely address one verified tenant, but is unnecessary until that requirement is established.

Do not reuse the current organization-only external-ID columns for raw Epic IDs. Preserve legacy values/indexes for compatibility initially; new mappings become authoritative for Epic, with reviewed migration of verified legacy namespaces later. A patient may have multiple external identities; one identity cannot point to multiple patients.

Use domain-separated HMAC-SHA-256 under a dedicated server-only lookup key, over unambiguously encoded namespace + resource type + exact case-sensitive FHIR logical ID. HMAC is a pseudonymous exact-match index, not anonymization or demographic search. Encrypt the raw external ID separately only if future authorized reads need it. Never put patient IDs, HMAC inputs or raw lookups in URLs/logs. Rotation needs a dual-read/dual-write/backfill plan; a key-version unique index alone does not prevent cross-version duplicate identities. Serialize lookup across all active versions and converge on one mapping before retiring a key.

### Canonical patient data and encryption

Keep names, DOB, contact information, language and external identifiers application-encrypted where retained. Use separate lookup and encryption keys; envelope metadata should include version and key ID. AES-GCM AAD should bind tenant, immutable record identity, schema/payload kind and, for revision documents, revision. Avoid encrypting nonessential demographics twice as another permanent chart copy: patient row is current identity information; artifacts preserve only the evidence/demographics actually needed to review that historical import, subject to retention policy.

Existing plaintext patient fields and mandatory DOB/contact/preference checks prevent a transparent switch. Proposed additive transition:

1. Add versioned encrypted demographic payload to `patients`, with an explicit representation discriminator and constraints so a row has one valid storage representation. Permit absent/partial source demographics honestly; no fake DOB, parsed name split, dummy contact or implied messaging consent.
2. Separate optional clinical identity from optional verified contact/preferences. In this milestone the latter may remain unknown/unset; delivery is still out of scope.
3. Route provider reads through a server-only authorized decryption adapter that returns the minimal display contract. A new encrypted row cannot safely be consumed by today's direct plaintext select projections until this adapter ships. Preserve legacy row behavior during rollout.
4. Backfill legacy plaintext only after a local rehearsal, backup, key-recovery check and verification. Remove plaintext via a separately approved follow-up after every reader/writer is migrated; permanent dual writes create unnecessary PHI copies and drift.

HMAC lookup of verified external identity avoids decrypting all patients to match an import. Do not add name/DOB blind indexes for auto-matching; they leak equality and are not reliable identities. A trusted manual same-organization linking workflow may eventually associate a second verified EHR identity with the existing patient.

Retain FHIR encounter time/precision/timezone in immutable evidence and optional protected source-time metadata. Propose allowing unknown visit date with explicit completeness metadata or refusing canonical linkage pending date resolution; recommend honest unknown dates with UI support. Do not silently coerce partial dates or future planned encounters into the existing mandatory date CHECK. This is an approval decision and requires changes to existing readers/tests.

### Link and version artifacts instead of duplicating visits

Add `patient_id` and `visit_id` to artifacts, with a composite tenant/patient/visit FK and tenant/connection FK. Backfill only after decrypting and validating each artifact against an approved namespace. Existing artifacts can remain explicitly legacy/unlinked during transition. Do not silently attach by patient name or date. Add supporting visit and owner/visit/time indexes based on actual reads.

Retain artifact owner and owner-only RLS for private drafts. Canonical identity deduplication is organization/source-level; a provider's draft is not. Two providers importing one encounter resolve to the **same patient and visit**, but retain separate private workspaces. This may intentionally retain two encrypted snapshots under distinct ownership, rather than introduce a second clinical store or silently share evidence. Storage-level snapshot deduplication can be evaluated later; it is not required for correct identity deduplication and must preserve access and historical evidence.

For future imports, detect unchanged snapshots with a **keyed digest of canonical normalized clinical content**, including completeness/issues, data scope, source identity and normalization schema version, while excluding volatile pull/refresh timestamps. Canonicalization must preserve clinically meaningful medication/dosage order and precision; only normalize genuinely unordered collections. A timestamp is retrieval provenance, not clinical version identity. Keep a separate last-checked/import-attempt timestamp/event if operationally needed, rather than modifying immutable evidence.

- Replay of an already processed server-established import occurrence → its existing artifact, even if other imports have happened since; no duplicate write or approval reset.
- New pull + same encounter/content/provider as the current latest workspace → existing artifact; no new draft or approval reset.
- Same encounter + changed content/completeness + same provider → new artifact linked to the same visit, optionally with predecessor artifact link; old snapshot/summary/history unchanged and new draft unapproved.
- Same encounter + another provider → same canonical visit, different private workspace; no access to the other provider's draft.
- Failed/incomplete refresh → current service preserves the previous cached snapshot when a previously known snapshot exists. Initial partial import must remain visibly partial. A newer complete snapshot must not erase or rewrite the old evidence.

For A→B→A clinical-content reversion on a new pull, create a **new unapproved artifact occurrence** linked to the same canonical visit; an old approval of A must not become approval of the new occurrence. The content digest therefore cannot be globally unique across all historical artifacts. Use a separate unique backend-established import-occurrence/idempotency key and serialize latest-workspace comparison under the provider/visit import lock, with an explicit monotonic occurrence sequence. Compare content with the latest workspace, not an arbitrary historical digest match. A replay of the original A request remains an idempotent replay, not a new pull. Expose which occurrence/evidence was reviewed.

Record an explicit `content_key_version` separately from `snapshot_schema_version`. Content-HMAC key rotation requires dual-version comparison/backfill while preserving artifact UUIDs and occurrence/idempotency identities, so an unchanged refresh does not create a new artifact solely because a digest key changed. Lock and compare all active digest versions during transition; cryptographic versioning is distinct from clinical normalization versioning.

Current timestamp-based keys must coexist during migration; add an explicit key/schema version and backfill using decrypted content before enforcing new uniqueness. Never silently recompute old keys and break existing duplicate behavior.

### One transaction for patient + visit + artifact

FHIR network calls, normalization and encryption happen before the database transaction. Do not hold row locks while waiting on Epic or a model. The browser submits no replacement patient, encounter, organization, provider or ciphertext.

A narrow backend-only import function should:

1. Verify actor and binding, lock/recheck membership, connection and registration lifecycle in a documented lock order compatible with revocation. Derive tenant from the locked connection; do not trust an arbitrary tenant argument. For service-role invocation the server must first verify the real staff session; the database role alone cannot establish actor identity.
2. Acquire transaction-scoped locks for source patient and encounter lookup keys in deterministic order. Recheck active key versions and upsert identities under unique constraints. Confirm an existing encounter mapping belongs to the resolved patient.
3. Insert canonical patient/visit only when absent, with validated encrypted data and honest missing-field handling. Resolve unique conflicts by rereading the canonical winner, not by returning partially committed candidates.
4. Under a deterministic provider/visit lock, resolve the unique import-occurrence key, compare with the latest workspace across active content-key versions, then insert the owner-private artifact with validated FK links, occurrence sequence, content digest/version and ciphertext, or return the exact existing artifact on replay/consecutive unchanged content. Preserve current draft/approval/history on replay; a new A→B→A occurrence starts unapproved.
5. Commit all canonical rows, mappings and artifact together. Any validation, permission, identity, FK or encryption-envelope error rolls back all app-table writes. Do not create a patient now and rely on an HTTP follow-up to create its visit later.

Generate candidate immutable UUIDs and encrypted payloads before calling the RPC. If a concurrent import already created the canonical patient, discard the losing candidate and retain the existing patient's ciphertext; do not attach ciphertext authenticated to candidate UUID A to canonical UUID B. Demographic updates to an existing patient should use a separately validated revision/CAS path after reconciliation, not overwrite identity during every import. Artifact ciphertext can always bind its own proposed UUID; duplicate-conflict recovery returns the winner and discards the unused ciphertext. These details must be included in transaction/concurrency tests.

Revocation should use lifecycle updates/deletes taking locks compatible with import. Merely SELECTing authorization once in a multi-statement function does not establish the desired ordering under concurrent revocation. Define commit ordering and test both race directions. Default function privileges must be explicitly revoked; no browser role should call a ciphertext/actor-forging API.

### Organization and provider authorization

Organization membership is the tenant boundary, not automatically proof of a treatment relationship. Current canonical rows are organization-wide, and every member role may use the approved sandbox connection. Before real PHI, choose explicitly whether all clinic staff can see patient/visit identity or whether care-team grants are required. Recommended default: minimum identity access needed for authorized work, private artifacts/drafts owner-only, no organization-admin or internal-admin clinical bypass. If treatment assignments are required, introduce an explicit access relation rather than treating `created_by` as the full care team.

Adding patient/visit FK links must not expose private evidence/summary ciphertext through expanded selects, security-definer views or an organization-wide dashboard. Use security-invoker views if needed, recheck owner on server reads, and keep provider display DTOs minimal. A revoked connection should stop source-backed artifact reads; retention/recovery access needs a separately authorized operational design rather than a backdoor admin policy.

### Existing summaries versus artifact summary history

They overlap as authored patient-summary content, but currently have different semantics:

| Aspect | `summaries` | Artifact summary + history |
| --- | --- | --- |
| Identity | One per canonical visit | One current draft per provider-owned immutable snapshot; many revisions |
| Representation | Plain text | Encrypted six-section JSON |
| Access | Any organization member | Importing owner only, active source access required |
| Lifecycle | Generated/sent fields | Draft/approval with revision conflict protection |
| Evidence | No snapshot FK | Artifact's immutable snapshot |
| RAG | Explicit helper can mirror/chunk it | No indexing or delivery on approval |

**Do not dual-write both summary stores.** First link artifacts to visits without copying content and keep legacy summaries/readers unchanged. The recommended eventual convergence is one encrypted authored-summary revision model with explicit evidence, authorship and visibility, reusing the current artifact drafting/history semantics. Retire or make legacy `summaries` a deliberately selected read-only compatibility projection only after all current consumers are adapted and any organization-visible approved version is explicitly chosen. A canonical visit can have several private provider drafts; `UNIQUE(visit_id)` cannot represent those. Never interpret `sent_at` as approval or auto-publish a provider-private approval.

The exact convergence migration is a separate phase: either retain artifact history as the single authoring source and repurpose legacy summaries to selected references, or move authoring to a generalized encrypted summaries/history model and retire artifact summary columns after backfill. The first minimizes immediate churn; the second is cleaner if non-Epic authoring needs full versioning. Recommend the first incrementally, with no automatic shared projection in this milestone. No patient/RAG/delivery behavior is proposed for implementation now.

## Proposed entity relationship diagram

This is the **target proposal**, not the current deployed/local schema. Mapping tables and artifact-to-visit links are future work; legacy summaries remain separate during the transition. Existing session binding remains encrypted; the diagram does not imply new plaintext session FKs.

```mermaid
erDiagram
    AUTH_USERS ||--o| STAFF_PROFILES : has
    STAFF_PROFILES ||--o{ ORGANIZATION_MEMBERS : joins
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : contains
    ORGANIZATIONS ||--o{ PATIENTS : scopes
    ORGANIZATIONS ||--o{ EHR_CONNECTIONS : approves
    EHR_APP_REGISTRATIONS ||--o{ EHR_CONNECTIONS : configures
    PATIENTS ||--o{ PATIENT_EHR_IDENTITIES : resolves
    EHR_CONNECTIONS ||--o{ PATIENT_EHR_IDENTITIES : namespaces
    PATIENTS ||--o{ VISITS : has
    VISITS ||--o{ VISIT_EHR_IDENTITIES : resolves
    EHR_CONNECTIONS ||--o{ VISIT_EHR_IDENTITIES : namespaces
    VISITS ||--o{ VISIT_ARTIFACTS : has_private_snapshots
    EHR_CONNECTIONS ||--o{ VISIT_ARTIFACTS : supplies
    AUTH_USERS ||--o{ VISIT_ARTIFACTS : owns
    VISIT_ARTIFACTS ||--o{ ARTIFACT_SUMMARY_HISTORY : versions
    VISITS ||--o| SUMMARIES_LEGACY : existing_summary
    VISITS ||--o{ VISIT_SOURCES : existing_documents
    PATIENT_EHR_IDENTITIES {
        uuid id PK
        uuid organization_id FK
        uuid connection_id FK
        uuid patient_id FK
        text external_id_hmac
        text encrypted_external_id
        integer lookup_key_version
    }
    VISIT_EHR_IDENTITIES {
        uuid id PK
        uuid organization_id FK
        uuid connection_id FK
        uuid patient_id FK
        uuid visit_id FK
        text external_id_hmac
        text encrypted_external_id
        integer lookup_key_version
    }
    VISIT_ARTIFACTS {
        uuid id PK
        uuid organization_id FK
        uuid patient_id FK
        uuid visit_id FK
        uuid connection_id FK
        uuid owner_id FK
        text content_hmac
        integer content_key_version
        text import_occurrence_key
        integer snapshot_schema_version
        text encrypted_snapshot
        text encrypted_summary
        integer revision
    }
```

Composite tenant consistency and source-key uniqueness described above are required even though Mermaid renders only abbreviated columns. `epic_visit_sessions` stays a separate short-lived encrypted transport cache; artifacts survive session expiry and must not depend on a cascading session FK.

## Synthetic complete import example (proposed)

Provider U is a current member of organization O and authorized for verified connection C. SMART context supplies synthetic Patient `example-p1` and Encounter `example-e1`. These are illustrative logical IDs, never real patient information.

1. Authenticate U, validate C, fetch those resources with C's server-side session, verify encounter.subject refers to that Patient, and normalize snapshot S with explicit warnings/statuses.
2. Compute patient lookup HMAC for `(O,C,Patient,example-p1)` and encounter lookup HMAC for `(O,C,Encounter,example-e1)`. Compute content HMAC over versioned normalized evidence excluding pull timestamps. Encrypt candidate patient demographics, needed external IDs and artifact snapshot using their immutable candidate UUIDs and domain-specific AAD.
3. Call the backend import transaction. It locks authorization and identity keys, creates or resolves canonical patient P and visit V, validates encounter→patient consistency, and creates owner U's artifact A with links `(O,P,V,C)`. All mapping/identity/artifact writes commit together. If P/V already exist, retain them; discard unused candidate ciphertext.
4. Replay returns A. A consecutive unchanged refresh returns A. Changed clinical content creates A2 referencing the same P/V, leaves A/history intact, and begins unapproved. If a later pull reverts to A's clinical content, it creates a new unapproved occurrence rather than borrowing A's approval. Another authorized provider resolves P/V but gets a different private workspace, with no access to these artifacts.
5. Generate from A2, review, save revision 1, then approve revision 2 with expected revision 1. Current summary and revision history commit atomically. Another save using revision 1 is rejected. Approval sends/indexes nothing. A lifecycle revocation ordered before the transaction's authorization lock prevents the import; subsequent reads are denied after revocation.

## Phased implementation plan (approval required before schema work)

| Phase | Proposed work | Acceptance / stop condition |
| --- | --- | --- |
| 0 — completed local validation | Preserve work, resume local Docker, apply existing pending migrations, fixture and local application fixes, catalog review and tests | Results above; no new architecture shipped |
| 1 — review decisions | Agree stable source namespace, unknown demographics/date policy, canonical identity visibility, owner-private drafts, encryption/key management, summary convergence | Explicitly reviewed design; resolve questions below before writing migrations |
| 2 — additive identity foundation | Add encrypted canonical representation, patient/encounter mappings, composite FKs/indexes, private linking fields with legacy compatibility; server read adapters | Synthetic migration rehearsal preserving existing fixtures; cross-tenant/FK/unknown-field/key-version tests; no new plaintext PHI writes |
| 3 — atomic import | Narrow authorized transaction, deterministic identity locks, content/crypto-versioned comparison, occurrence idempotency, repeat/concurrent import handling and immutable evidence | Parallel imports yield one patient+visit; replay stable; A→B→A starts unapproved; rotation does not duplicate unchanged content; cross-patient encounter conflict rejected; partial failures roll back; revocation race and encryption AAD/candidate UUID tests |
| 4 — local backfill and reader integration | Reconcile existing artifacts by verified connection; preserve ciphertext/history and privacy; link only unambiguous identities; dashboard/read adapters honor chosen visibility | Counts/references/history/approval unchanged for legacy rows; no accidental shared drafts; rollback plan tested on synthetic local data |
| 5 — summary convergence | Select single authoring/revision source, adapt legacy summary readers, preserve evidence/approval metadata and remove redundant authoring paths only after validation | No dual writes; no stale-revision overwrite; no unintended RAG calls, publication or delivery; all prior source/chat consumers remain functional |
| 6 — acceptance/hardening | Authorized sandbox end-to-end launch/import/generate/edit/save/reload/approve and revocation tests; retention/key-recovery/audit/response-limit planning | Clearly recorded sandbox pass; production work remains a separate authorization |

Every schema phase requires review, local migration/upgrade tests against populated synthetic data, pgTAP isolation/constraint tests, application regressions, TypeScript/lint/build and independent correctness/security reviews. Do not use reset to make upgrade tests pass. Performance indexes should follow actual lookup/list patterns and EXPLAIN evidence, not indiscriminate duplication.

### Decisions to review together

1. Approve canonical patients/visits with connection-scoped identity mappings and private artifact links, rather than a new Epic chart hierarchy?
2. Is organization-wide patient/visit identity visibility intended for all clinic members, or must care-team access be modeled before imported identities appear there?
3. May canonical records explicitly represent unknown/partial DOB/contact/date without fabricated values or messaging preference?
4. Keep artifact authoring/history as the initial single draft authority, with legacy summary consumers isolated until a separate convergence phase?
5. Which key custodian, rotation/recovery process and retention policy will own encrypted demographic/identity/artifact data before any real PHI deployment?

## Files changed in this task

- `supabase/tests/database/12_visit_artifacts.test.sql`: remove outdated organization fixture column.
- `utils/epic/visit-types.ts`: optional clinical/verification status fields.
- `utils/epic/normalize.ts`: retain those source statuses.
- `utils/artifacts/summary.ts`: propagate statuses, generation instruction and encrypted-size validation.
- `app/provider/artifacts/[artifactId]/actions.ts`: safe size-specific save error.
- `components/summary/Workspace.tsx`: display imported status qualifiers, including explicit unknown values.
- `tests/artifact-summary.test.ts`: Unicode/envelope and status regressions.
- `docs/Summary_Workspace.md`: current local verification, status/size behavior and de-identification limits.
- `docs/JayCare_Engineering_Context.md`: correct obsolete blanket prohibition on the now-existing narrowly scoped privileged clients; link this review.
- `docs/EHR_Integration_Architecture.md`: link current catalog/architecture review while retaining historical foundation notes.
- `docs/Epic_Database_Architecture_Review.md`: this report and proposal.

No package, environment, production configuration, migration file or git metadata was changed by this task. Build/type checks may update ignored generated build/cache files. The pre-existing working tree modifications remain uncommitted.

## Reference basis

Repository truth: the fifteen migrations, local catalogs, `utils/epic/*`, `utils/artifacts/*`, artifact routes/actions, provider queries, existing summary ingestion helper and executed tests. Design intent: `JayCare_Engineering_Context.md`, `EHR_Integration_Architecture.md`, `Summary_Workspace.md`, `epic-visits.md`, `Frontend_Architecture.md` and RAG docs. Older EHR foundation/sandbox paragraphs contain historical claims superseded by their update banners; in particular SMART retrieval and narrowly scoped service-role storage now exist.

Platform review references: [Supabase changelog](https://supabase.com/changelog), [RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security), [multiple-policy advisor](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies), [extension-schema advisor](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public). Installed Next.js 16.2.9 documentation, rather than assumed earlier framework behavior, supplied Server Action security guidance. Architecture recommendations are engineering proposals, not claims of regulatory certification or live clinical safety.

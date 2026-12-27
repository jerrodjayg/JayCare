# JayCare Engineering Context

## Start here

This is the decision and status index for JayCare. Read the relevant guide before changing a subsystem. Check the branch and migrations against this record. The two root-level project and RAG status reports, dated measurements and Sprint 1 assignments are historical snapshots.

| Engineering question | Detailed source |
| --- | --- |
| How do staff log in, join an organization and navigate provider views? | [Authentication](#authentication), [frontend architecture](Frontend_Architecture.md) and [provider milestone](Milestone_1_Implementation.md) |
| How are EHR registrations, connections and encounters authorized? | [EHR architecture](EHR_Integration_Architecture.md) and [Epic visit backend](epic-visits.md) |
| How do import, review, approval, AI controls and key rotation work? | [Summary workspace](Summary_Workspace.md) and [security guidelines](../SECURITY_GUIDELINES.md) |
| What exists in Postgres and what is proposed for canonical identity? | [Database review and ERD](Epic_Database_Architecture_Review.md#proposed-entity-relationship-diagram) |
| How are retrieval scope, patient access and evidence tested? | [RAG architecture](RAG_Architecture.md), [database handoff](JayCare_RAG_Database_Handoff.md) and [evidence decision contract](Evidence_and_Escalation.md#decision-contract) |

## Approved decisions

These constraints guide future work. Implementing pending features still requires explicit approval under [AGENTS.md](../AGENTS.md).

- **Organization and identity.** Organization administrators enter through invitations and invite providers into their organization. Verify membership and role for the requested operation. Keep internal administration separate. Each organization owns its patient records. Reuse JayCare patient and visit UUIDs as canonical IDs. Resolve external identifiers through separate, EHR-independent patient and encounter mappings scoped to an organization and verified source. Never automatically merge people across organizations or infer identity from demographics.
- **Artifacts and summaries.** A canonical visit may have several private workspaces. Keep immutable encrypted evidence, provider ownership, revision conflict checks and approval history. Linking an artifact must preserve its revisions and avoid copying its summary into legacy summaries or retrieval sources. Approval alone authorizes no publication, indexing, delivery or patient access.
- **AI privacy.** Minimize evidence and treat remaining clinical text as sensitive. Require explicit provider, endpoint and model approval for each outbound generation or embedding request. Default to denial. Keep clinical inputs, responses and credentials out of logs and diagnostics.
- **Import authorization.** Derive the provider from authenticated context. Bind the server-verified encounter to that provider and organization. Active members with either role (`admin` or `member`) may import through an approved active connection with a valid registration. Check authorization under database locks on every insert and replay. Enforce tenant consistency in the database.
- **Patient verification.** Before disclosing a summary or enabling patient chat, verify the recipient and resolve one authorized organization, patient, visit and released revision on the server. An EHR match identifies a chart. It provides no proof of the recipient's identity. The existing `patient_access` table stores a visit-scoped token hash. The verification protocol and access endpoint are pending.
- **Evidence sufficiency.** Require direct, consistent support for every requested detail within authorized evidence. Similarity scores and citations alone cannot establish sufficiency. Clarify ambiguity, withhold unsupported or conflicting answers, and prioritize urgent routing. Keep a provider follow-up request distinct from confirmed delivery or monitoring.

## Implementation checkpoints

The latest combined local check covers Burst 3B on `feat/burst-3-canonical-identities` from `c51e0ce`. Check the current checkout before relying on a feature. These results establish local behavior only.

| Milestone | Verified scope | Boundary |
| --- | --- | --- |
| Provider and Epic baseline, including Burst 1, `7c014f2` | Staff sign-in, sandbox SMART launch, private encounter artifacts, summary editing and approval, prompt minimization and outbound AI controls | The legacy visit dashboard and imported artifact workspace use separate data paths. |
| Burst 2, `b027abe` | [Signed transactional import](Summary_Workspace.md#burst-2-transactional-import), organization constraint, concurrent revocation and duplicate handling | Local migration rehearsal preserved the artifact and two revisions. Live browser import through approval remains unverified. |
| PR #5, `841d227`, integrated locally | [Synthetic evidence evaluation and mock escalation inbox](Evidence_and_Escalation.md) coexist with Burst 2. | The prototype does not gate the existing answer generator or provide a staffed queue. No patient release has been verified. |
| Burst 3A, approved checkpoint on `feat/burst-3-canonical-identities` from `ed823d8` | [Canonical identity foundation](Epic_Database_Architecture_Review.md#burst-3a-local-schema) adds private mappings, protected canonical rows and optional artifact links. | Pre-3B artifacts remain unlinked and private. Direct staff queries see legacy canonical rows only. |
| Burst 3B, approved and implemented locally | [Signed canonical imports](Epic_Database_Architecture_Review.md#burst-3b-transactional-import) resolve source mappings, reuse unchanged workspaces and preserve previous approvals on change. | [Key provisioning](Summary_Workspace.md#local-key-provisioning) and a fresh pull are required for live use. No live Epic acceptance or production rollout. |

## Remaining roadmap and decisions

1. **Defer Burst 3C historical backfill for the MVP.** Preserve existing artifacts, revisions, approvals and legacy summaries in place. Use Burst 3B for fresh authorized imports. Reopen reconciliation only if a specific historical workspace needs a canonical link and its source and identity can be verified. Bulk key migration and provider-facing identity readers remain separate decisions. Require explicit clinical access before disclosing imported identities. See the [local inventory and sandbox acceptance record](Summary_Workspace.md#mvp-backfill-decision-and-sandbox-acceptance).
2. **Patient access and release remain pending.** Define verification, expiry, revocation, recovery, the approved revision eligible for release and recipient-scoped access tests before enabling delivery or chat. Keep provider approval and patient release separately auditable.
3. **Evidence and escalation require a separate integration decision.** Evaluate fresh cases and safety routing, establish responsibility for follow-up, and design authorized, durable, idempotent requests before connecting real users. See [integration boundaries](Evidence_and_Escalation.md#integration-boundaries).
4. **Sandbox acceptance and operational readiness.** Verify the complete authenticated workflow, access revocation, retention, key recovery and audit controls. Production changes require separate authorization.

## Verification and handoff

Use synthetic fixtures and a local database. Choose checks by the behavior changed and record failures and skipped checks. For combined backend changes, run the following baseline.

- Run `npm run test:unit`, `test:epic`, `test:artifacts`, `test:invite`, `test:organization` and `test:provider` through npm. The unit script alone covers only RAG and AI privacy. Run `npm run test:provider:integration` with verified loopback configuration.
- For database or import changes run `npm run test:db -- --local` and `npm run test:epic:transactions`. Rehearse upgrades on populated synthetic data without a reset. Verify tenant isolation, owner privacy, both revocation orderings, duplicate imports, rollback and revision preservation.
- For evidence changes run the [synthetic replay and sensitivity checks](Evidence_and_Escalation.md#reproduce-the-evaluation). Verify both refusal behavior and missed supported answers. Check that disallowed AI calls fail closed.
- Run `npx tsc --noEmit`, `npm run lint` and a local `npm run build`. Follow the independent correctness, security and data-leakage review requirements in [AGENTS.md](../AGENTS.md).

At the combined checkpoint, 156 unit tests, 447 database assertions, nine import scenarios, six provider integration tests, both evidence replays, the AI denial check, type checking and the build passed. Full lint reported 14 existing navigation errors in `app/privacy/page.tsx`. These counts describe that revision. Record fresh results after each implementation task in the owning guide.

# Overview

JayCare is an AI-powered post-visit care platform for healthcare
providers.

The product integrates alongside an existing Electronic Health Record
(EHR) rather than replacing it.

The goal is to help patients understand what happened during their visit
by transforming clinical documentation into patient-friendly summaries
and providing a safe AI assistant for follow-up questions.

JayCare is **not** another patient portal. Existing systems such as
MyChart continue to handle appointments, billing, prescriptions, and
record storage. JayCare focuses on the experience after the visit.

------------------------------------------------------------------------

# Target user flow

## Provider

1.  Log in
2.  Import an authorized patient encounter
3.  Generate an AI summary
4.  Review and edit the summary
5.  Approve the summary, then separately authorize patient release and delivery

## Patient

1.  Verify identity and receive visit-scoped access
2.  View visit summary
3.  View medications and important test results
4.  Ask follow-up questions
5.  Questions requiring clinical judgment are flagged for provider
    review

------------------------------------------------------------------------

# Core Product Philosophy

-   AI augments providers, it does not replace them.
-   Every AI response must be grounded using retrieved visit information
    and provider knowledge.
-   Providers always retain final approval over patient-facing content.
-   Escalate uncertain or clinically sensitive questions to providers.

------------------------------------------------------------------------

# Technology Stack

## Frontend

-   Next.js (App Router)
-   React
-   TypeScript
-   Tailwind CSS

Responsibilities: - Responsive UI - Provider dashboard - Patient
dashboard - Authentication pages - Onboarding - API communication

------------------------------------------------------------------------

## Backend

-   Supabase

Used for: - PostgreSQL database - Authentication - Row Level Security -
Storage - Realtime (future)

------------------------------------------------------------------------

## Authentication

Supabase Auth handles:

-   Create account
-   Login
-   Logout
-   Secure sessions
-   Password hashing
-   Session persistence

Temporary pages for Sprint 1:

-   /create-account
-   /login
-   /provider/dashboard

The authentication logic should remain separate from page styling so the
designer can replace the UI later.

**Sprint 1 status (implemented):** `/login`, `/create-account`, and
`/provider/dashboard` now exist. Email/password auth is wired through
`@supabase/ssr` using Server Actions (`app/auth/actions.ts`), with the session
kept in cookies using the library defaults (`httpOnly: false`) and refreshed by
the Next.js 16
**Proxy** (`proxy.ts` → `utils/supabase/proxy.ts`; note Next.js 16 renamed
Middleware to Proxy). `/provider/*` is protected in two layers — an optimistic
Proxy redirect plus an authoritative server-side check via the Data Access
Layer (`utils/supabase/dal.ts`). Env vars: `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`).

Staff-session cookies are currently readable by browser JavaScript; the earlier
HttpOnly claim was incorrect. This differs from the separate, explicitly
HttpOnly Epic OAuth transaction cookie. See Frontend Architecture for details.

See **`docs/Frontend_Architecture.md`** for the full folder structure, auth data
flow, and design decisions, and **`SECURITY_GUIDELINES.md`** for secrets
handling, auth security, and login-abuse prevention.

Internal JayCare authorization is intentionally separate from customer staff
authorization. Customer staff resolve through `staff_profiles` and
`organization_members`; internal staff resolve through the UUID-only
`internal_admins` table. Customer organization roles never confer access to
`/internal/*`.

`/internal/login` is the public entry point for internal staff. It authenticates
email and password with Supabase Auth, then authorizes exclusively by checking
whether `auth.uid()` exists in `internal_admins`. Every matching UUID has the
same internal access. Non-members are signed out and denied; no email list,
role hierarchy, permission model, or organization membership is used.

Internal administrators can create organizations at
`/internal/organizations/new`. The page and write action both require
`requireInternalAdmin()`. On a valid submission, the organization is persisted
immediately; address line 2 is optional and is stored as `NULL` when omitted.
A server-generated invite token is SHA-256 hashed. A narrowly
scoped PostgreSQL function inserts the organization and the associated
`organization_invites` hash in one transaction; either both rows commit or both
roll back. A private UUID idempotency ledger prevents concurrent or replayed
form submissions from inserting duplicates. Only the raw `/invite/<token>` URL is returned once for manual
copying. The raw token is never stored. Email sending is a separate concern;
the organization already exists before the recipient opens the invite.

The customer onboarding route is `/invite/[token]`. It validates and SHA-256
hashes the raw URL token on the server, then calls a narrow lookup function that
returns only the existing organization name and
`organization_invites.recipient_email`. Unused invites expire after seven days.
The recipient either signs into an
existing Supabase Auth account with that invited email or creates a new account
with it; the browser cannot submit a replacement email or organization ID. An
authenticated transaction function rechecks `auth.uid()` against the invited
email in `auth.users`, creates `staff_profiles` when absent, inserts an `admin`
`organization_members` row, and deletes the invite. The app-table mutations and
invite deletion are atomic. Supabase Auth is an unavoidable outer transaction
boundary, so a failed database finalization preserves the invite for retry.
Successful recipients enter `/provider/dashboard`. This customer membership
flow never creates an organization and never grants `internal_admins` access.
The invite URL is the bearer proof used for onboarding; the route prevents
referrer and browser-cache disclosure, while production request logging must
redact `/invite/*` paths.

------------------------------------------------------------------------

# EHR and AI boundaries

A vendor application registration can serve several organizations. Each organization controls its own verified connection and approval lifecycle. An issuer URL alone cannot establish ownership. Use the [connection model](EHR_Integration_Architecture.md) for metadata and the [workspace contract](Summary_Workspace.md) for signed imports, draft generation and revision handling.

Summary generation and RAG share generation adapters for local Ollama and Anthropic. Summary prompts use saved encounter evidence. Follow-up retrieval uses separately scoped sources. Apply [Burst 1 privacy controls](Summary_Workspace.md#burst-1-ai-privacy-december-17-2026) to both paths.

# Retrieval Augmented Generation (RAG)

See **`docs/RAG_Onboarding.md`** for a plain-language walkthrough and local setup
instructions (Docker, Ollama, seeding, evaluation) — start there if you have not
worked on this pipeline before. See **`docs/RAG_Architecture.md`** for the full
design, the isolation model, evaluation methodology, and known weaknesses. This
section is the summary.

## Retrieval sources (current reality)

There are **no structured clinical tables** — no diagnoses, medications, test
results, or imaging tables exist. Every clinical fact reaches retrieval as
unstructured text through one of three routes:

1.  **Visit documents** — `visit_sources.source_text` (discharge instructions,
    visit notes) chunked into `document_chunks`.
2.  **Visit summary** — `summaries.content`, mirrored into a `visit_sources` row
    with `source_type = 'visit_summary'` and chunked like any other document.
    The mirror exists because `message_sources` can only cite chunk IDs, so an
    unchunked summary could not be cited.
3.  **Approved organization knowledge** — `organization_sources` chunked into
    `organization_chunks`. Only rows with `approved_at` set are retrievable.

An earlier draft of this document listed structured diagnosis/medication/imaging
sources as if they existed. They do not, and nothing is planned in this task.

## Pipeline

```text
patient question
  -> embed query (local bge-small-en-v1.5 by default; provider is swappable)
  -> match_document_chunks      scoped to organization + patient + visit
   + match_organization_chunks  scoped to organization, approved only
  -> rank (visit evidence weighted above organization evidence)
  -> below the baseline retrieval threshold? refuse before generation
  -> otherwise: model -> grounded answer + [S#] citations -> chunk IDs
```

The generation model is pluggable (`ollama` locally, `anthropic` for Claude).
Claude is used **only for generation** — it is not the embedding provider.

## Non-negotiables

-   RLS blocks cross-organization access, but does **not** prevent mixing two
    visits within one organization. Retrieval must always filter
    `organization_id`, `patient_id`, and `visit_id` explicitly.
-   RAG uses the signed-in caller's RLS-scoped client. The [Epic visit service](./epic-visits.md)
    uses privileged server access for encrypted sessions, and the workspace uses it for
    the restricted summary-save RPC. Keep privileged clients out of retrieval.
    [Artifact imports](./Summary_Workspace.md#burst-2-transactional-import) use the
    provider's authenticated client and a server-signed request. The database
    checks authorization and inserts the artifact in one transaction.
-   When retrieval finds insufficient evidence the system refuses rather than
    answers. The refusal path is enforced in code — no model is called at all
    when the floor is not cleared — but **measurement has shown the floor does
    not actually fire.** On the evaluation corpus, unanswerable questions score
    0.618–0.671 while correctly answered ones start at 0.490, so no threshold
    separates them and every observed refusal came from the model honouring its
    instructions. Treat "the code refuses" as an unproven claim until a real
    support check replaces the floor. See `docs/RAG_Architecture.md` §12.

## Evidence and escalation prototype

The [evaluation report](Evidence_and_Escalation.md#measured-results) compares the retrieval floor, saved model responses and proposed evidence checks. Use the [decision contract](Evidence_and_Escalation.md#decision-contract) to interpret synthetic demo behavior. Earlier retrieval measurements are documented in [RAG architecture](RAG_Architecture.md).

# Sprint 1 responsibilities (historical)

## Backend Lead

-   Database schema
-   API endpoints
-   Summary generation
-   Chat endpoint
-   RAG
-   Provider knowledge ingestion
-   Security

## Frontend Engineer

-   Temporary authentication pages
-   Supabase authentication
-   Protected routes
-   Application routing
-   Frontend architecture
-   Replace temporary pages with designer UI

## Designer

-   Landing page
-   Color palette
-   Design system
-   Onboarding flow
-   Login/create account UI
-   Dashboard screens

## Outreach Lead

-   Prospect list
-   Demo outreach
-   Discovery calls
-   Feedback tracking

------------------------------------------------------------------------

# Coding Standards

-   Keep components modular.
-   Separate business logic from UI.
-   Prefer reusable components.
-   Do not hardcode API responses.
-   Use environment variables for secrets.
-   Keep authentication independent of presentation.

------------------------------------------------------------------------

# Long-term demo goal

Deliver an end-to-end demo where:

-   Provider logs in
-   Imports a visit
-   Generates an AI summary
-   Approves the summary
-   Patient views the summary
-   Patient chats with JayCare
-   Questions requiring provider review are flagged

The objective is to demonstrate the complete workflow, not a
production-ready healthcare platform.

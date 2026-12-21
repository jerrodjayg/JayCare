# JayCare Engineering Context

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

# Primary User Flow

## Provider

1.  Log in
2.  Import a patient visit (mock EHR for V1)
3.  Generate an AI summary
4.  Review and edit the summary
5.  Approve and send to the patient

## Patient

1.  Receive secure access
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

# EHR Integration Foundation

**December 10, 2026 review:** [Epic_Database_Architecture_Review.md](Epic_Database_Architecture_Review.md) records the actual local schema, 436 passing database assertions, implementation fixes and proposed canonical patient/visit integration. Proposed relationships remain unimplemented pending architecture review.

**November 23, 2026 update:** See `docs/Summary_Workspace.md` for the implemented login-bound Epic artifact import and summary review workflow. The older foundation-only statements below are historical. Artifacts are separate from the existing patients/visits schema; drafts are not indexed into RAG and approval does not deliver to patients. Server-only privileged clients now have narrowly bounded encrypted-session/artifact responsibilities, superseding the earlier blanket statement that none exists.

The database now distinguishes vendor application metadata from
organization-specific connection metadata. `ehr_app_registrations` represents
a vendor, environment, and client ID issued for JayCare; one registration may
be shared by multiple organizations. `ehr_connections` represents a clinic's
independent connection lifecycle and FHIR base URL. Authenticated organization
members can read only their own connection rows, while app registrations and
all direct lifecycle writes remain unavailable to browser roles.

The approved data contract prohibits secrets, tokens, private keys, credential
references, and PHI in this foundation; future privileged writers must enforce
that rule because text columns cannot classify their contents. A FHIR base URL
is not assumed to identify an organization globally and must later be
canonicalized and verified by privileged server code. Only active connections
will eventually be eligible for SMART launches. SMART/OAuth flows, credential
management, launch sessions, audit events, FHIR requests, and imports remain
future work; this schema does not connect JayCare to an EHR.

See **`docs/EHR_Integration_Architecture.md`** for the table boundary,
lifecycle, access model, and explicitly deferred capabilities.

------------------------------------------------------------------------

# AI Stack

## LLM

Claude

Responsibilities:

-   Patient summary generation
-   Patient follow-up assistant
-   Grounded answers only

Claude should never answer without retrieved context.

------------------------------------------------------------------------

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
  -> insufficient evidence? refuse WITHOUT calling a model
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

## Evidence and escalation prototype (2026-12-18)

Mengzhen's AI-01 through AI-05 work adds an 80-question synthetic benchmark
split by visit, an audit of local model responses, a rule-based evidence
check and an interactive mock inbox. The prototype answers with
direct quotations from one fictional approved summary, asks clarifying
questions or withholds unsupported answers. Urgent guidance takes priority.
It has no connection to live patient records, delivery or monitoring.

The existing generator remains the comparison baseline. In 40 held-out cases
the prototype withheld all 30 unsupported questions but also missed five of
the ten answerable ones. The [report](./Evidence_and_Escalation.md) explains
the limitations, routing rules and reproducible commands.

## Measured status (2026-08-16)

Executed against the local stack with `bge-small-en-v1.5` and
`ollama:qwen2.5:7b-instruct`: recall@K 100%, MRR 0.731, grounding 12/12,
**0 leaks**, and 4/4 isolation probes passed. At that measurement, the database
suite contained 289 pgTAP assertions; after the EHR metadata foundation was
added on 2026-08-22, the complete database suite contains 409 passing
assertions. The optional organization address update on 2026-08-23 increased
the complete suite to 413 passing assertions. The corpus is nine synthetic
sources, which is enough to prove isolation and not enough to tune retrieval.

------------------------------------------------------------------------

# Sprint 1 Responsibilities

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

# Current Goal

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

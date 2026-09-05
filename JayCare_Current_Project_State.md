# JayCare Current Project State

**Reviewed:** 2026-08-25  
**Scope:** Current repository code, migrations, tests, configuration, and documentation. This review did not connect to the hosted Supabase project.

## Status labels

- **Implemented and verified:** Present in code and exercised successfully during this review.
- **Implemented, not fully tested:** Present and builds, but lacks a current database, browser, or end-to-end test.
- **Partially implemented:** A foundation exists, but users cannot complete the capability in the app.
- **Planned only:** Described in documentation or UI copy, with no working application path.
- **Unknown:** Cannot be confirmed from this repository.

## Current snapshot

JayCare is currently an early application and database foundation, not an end-to-end post-visit product. The running app has a marketing site, provider email/password authentication, a placeholder provider dashboard, internal-admin organization creation, and organization invite acceptance. It does **not** yet let a provider import a clinical visit, generate and approve a summary, deliver it to a patient, or open a patient chat. The production build currently exposes nine routes, including `/`, the auth pages, internal organization creation, `/invite/[token]`, and `/provider/dashboard`. Evidence: `app/`, `components/`, and the 2026-08-25 `npm run build` route output.

## What is implemented

| Capability | Status | Current reality and evidence |
| --- | --- | --- |
| Marketing site | **Implemented and verified** | Responsive landing page, theme switch, product mockups, and Calendly demo links. It builds successfully. `app/page.tsx`, `app/globals.css` |
| Provider authentication | **Implemented, not fully tested** | Supabase email/password sign-up, sign-in, sign-out, cookie refresh, and protected-route redirects are present. No browser or auth integration tests exist. `app/auth/actions.ts`, `utils/supabase/`, `proxy.ts` |
| Provider dashboard | **Partially implemented** | The protected page shows the signed-in email and a logout button only. It does not load organizations, patients, visits, summaries, or messages. `app/provider/dashboard/page.tsx` |
| Internal admin access | **Implemented, not fully tested** | Internal access is separate from customer membership and checks `internal_admins` through a server-side database function. The UI and guards build, but the database suite was not runnable in this review. `app/internal/`, `utils/supabase/dal.ts`, migration `20260809010315_add_internal_admin_authorization.sql` |
| Organization creation and onboarding | **Implemented, not fully tested** | An internal admin can create an organization and receive a one-time invite URL. The recipient can sign in or sign up and join as an organization admin. Invite and form validation tests pass; current database execution is unverified. `components/internal/`, `app/invite/[token]/`, migrations `20260823230927_make_organization_address_line_2_optional.sql` and `20260810180719_accept_organization_invite.sql` |
| Database foundation | **Implemented, not freshly verified** | Thirteen migrations define 19 tables for organizations, staff, patients, visits, summaries, access tokens, RAG knowledge, conversations, internal admins, and EHR metadata. The repository contains 413 pgTAP assertions. `npm run test:db` could not connect because no local Supabase database was running. `supabase/migrations/`, `supabase/tests/database/` |
| RAG backend | **Partially implemented** | Chunking, embeddings, ingestion, scoped retrieval, prompting, answer generation, citations, and an evaluation harness exist. All 66 RAG unit tests pass. There is no chat route, patient UI, or production caller for `persistAnswer()`. `utils/rag/`, `scripts/rag/`, `docs/RAG_Architecture.md` |
| EHR integration | **Partially implemented** | Database tables model app registrations and organization connections. There is no SMART launch, OAuth/PKCE, credential handling, FHIR request, or import code. `20260822172457_add_ehr_registration_and_connection_schema.sql`, `docs/EHR_Integration_Architecture.md` |
| Summary generation, patient summary view, and delivery | **Planned only** | Tables and marketing mockups exist, but no summary-generation service, approval screen, patient page, SMS provider, or email provider is implemented. `public.summaries`, `patient_access`, `app/page.tsx`; no matching application routes or messaging dependency |

## Main technologies and services

- Next.js 16.2.9 App Router, React 19.2.4, and strict TypeScript. Next.js uses the newer `proxy.ts` convention. `package.json`, `AGENTS.md`
- Supabase Postgres 17, Auth, SSR cookie clients, Row Level Security, and pgvector. `package.json`, `supabase/config.toml`, `utils/supabase/`
- Custom CSS tokens and CSS Modules. Tailwind 4 is installed but the application documentation says it is not used for component styling. `app/globals.css`, `app/**/*.module.css`, `docs/Frontend_Architecture.md`
- RAG embeddings default to local `bge-small-en-v1.5`; OpenAI and Voyage adapters are available. Generation supports local Ollama, Anthropic, and a test-only extractive generator. `utils/rag/embeddings.ts`, `utils/rag/answer.ts`, `.env.example`
- Node's built-in test runner and Supabase pgTAP database tests. `package.json`, `utils/rag/*.test.ts`, `supabase/tests/database/`

## System status

### Database and authentication

The schema has strong tenant relationships and RLS across the public application tables. Authenticated staff access is organization-scoped, while visit retrieval adds explicit organization, patient, and visit filters. `patient_access` has no browser grants or policies, so it is a placeholder rather than a patient authentication path. The hosted project's migration state is **unknown** because this review inspected files only. Evidence: `20260724181426_add_tenant_rls_policies.sql`, `20260810210000_add_rag_ingestion_and_retrieval.sql`.

Provider auth is Supabase email/password with server-side `getUser()` checks. Internal JayCare authorization uses a separate UUID allow-list. The generic `/create-account` action creates an Auth account but does not create a staff profile or organization membership; organization membership is created through invite acceptance. Evidence: `app/auth/actions.ts`, `utils/supabase/dal.ts`, `app/invite/[token]/actions.ts`.

### Security

The frontend uses only the Supabase publishable key; no service-role client is present. Invite tokens are generated with 32 random bytes, stored only as SHA-256 hashes, expire after seven days, and use `no-referrer` and `no-store` response headers. Privileged organization and invite operations use narrow database functions with explicit grants. Evidence: `.env.example`, `app/internal/organizations/new/actions.ts`, `app/invite/[token]/`, `next.config.ts`, relevant migrations.

Important gaps remain: application-level login rate limiting is absent; CAPTCHA, MFA, and production SMTP are not configured; no Content Security Policy is defined; and upstream `/invite/*` log redaction cannot be confirmed from the repository. `SECURITY_GUIDELINES.md`, `supabase/config.toml`, `next.config.ts`.

### Messaging, RAG, and EHR

Conversation and message tables exist, and RAG code can prepare and persist assistant answers. No application endpoint calls that pipeline. There is also no SMS/email delivery implementation; organization invite links are copied manually. Evidence: `20260724174403_create_conversation_schema.sql`, `utils/rag/answer.ts`, `components/internal/CreateOrganizationForm.tsx`.

The RAG implementation is real but remains unsafe to expose to patients without more work. A documented synthetic evaluation reported zero isolation leaks, but only nine sources and twelve questions were used. More importantly, the similarity threshold could not separate answerable from unanswerable questions; current refusal behavior depends on the language model following instructions. Evidence: `docs/RAG_Architecture.md` sections 12–14.

EHR work is schema-only. The metadata model intentionally separates a vendor app registration from an organization's connection, and browser writes are denied. Connection lifecycle functions and all actual EHR communication remain unbuilt. Evidence: `docs/EHR_Integration_Architecture.md`.

## Important decisions already made

- Keep authentication logic in Server Actions and a server-side data-access layer, separate from replaceable UI. `docs/Frontend_Architecture.md`
- Treat Supabase RLS as the main tenant boundary and do not use a service-role client in the application. `.env.example`, `SECURITY_GUIDELINES.md`
- Keep JayCare internal authorization separate from organization membership. `internal_admins` grants internal access by Auth UUID only. `SECURITY_GUIDELINES.md`
- Store only hashes of bearer invite tokens and return the raw invite URL once. `app/internal/organizations/new/actions.ts`
- Prefer local AI providers by default to avoid sending patient text outside the local infrastructure. Hosted providers remain optional. `.env.example`, `utils/rag/`
- Keep embeddings model-tagged and dimensionless until a model is selected. This permits comparison but prevents a scalable vector index today. `20260810210000_add_rag_ingestion_and_retrieval.sql`
- Keep EHR credentials and PHI out of the current EHR metadata tables. `docs/EHR_Integration_Architecture.md`

## Known problems and blockers

1. The product has no complete clinical workflow; the current dashboard is a placeholder.
2. Patient authentication/token resolution, patient pages, chat APIs, summary generation, and message delivery are missing.
3. RAG refusal has no reliable mechanical support check. The current similarity floor is ineffective on the documented fixture.
4. RAG writes are not fully transactional. `message_sources.chunk_id` is polymorphic and enforced only by application code; `persistAnswer()` can store a message before its citations fail. `utils/rag/answer.ts`
5. There is no vector index, and the RAG evaluation corpus is too small to support production-quality retrieval claims. `docs/RAG_Architecture.md`
6. Database tests could not be rerun because the local Supabase database was unavailable. Whether the hosted project contains every migration is unknown.
7. Documentation has drifted. `README.md` still says RAG is future work, while `utils/rag/` implements it. `docs/JayCare_RAG_Database_Handoff.md` also lists several RAG modules as missing; `docs/RAG_Architecture.md` and the code are newer and should be trusted for current RAG status.

## Recommended next steps

1. Restore the local Supabase stack, apply all migrations from a clean reset, and rerun all 413 pgTAP assertions. Confirm the hosted migration state separately.
2. Fix the stale README and RAG handoff document so onboarding material matches the code.
3. Replace the RAG similarity-floor refusal with a measured support check, then expand the adversarial and clinical evaluation corpus.
4. Build the smallest provider-side clinical capability: create/import visit source data, generate a summary, and support provider review. Keep EHR import separate until its security design is complete.
5. Design patient token resolution, then add the patient summary page and chat endpoint. Make answer-plus-citation persistence transactional and close the `message_sources` integrity gap first.
6. Select and integrate delivery services, then add rate limiting, bot protection, CSP, production SMTP, monitoring, and invite-path log redaction before handling real patient data.

## Read these files first

1. `AGENTS.md` and `CLAUDE.md` — repository operating rules and Next.js version warning.
2. `README.md` — setup and basic structure, with the RAG-status caveat noted above.
3. `docs/Frontend_Architecture.md` and `SECURITY_GUIDELINES.md` — routing, auth, onboarding, and security boundaries.
4. `docs/RAG_Onboarding.md` and `docs/RAG_Architecture.md` — current RAG implementation, testing, and known weaknesses.
5. `docs/EHR_Integration_Architecture.md` — exact EHR foundation boundary.
6. `supabase/migrations/` and `supabase/tests/database/` — authoritative database structure, permissions, and intended verification.

## Verification performed for this review

- `npm run lint` — passed.
- `npm run build` — passed; all current App Router routes generated.
- `npm run test:unit` — 66/66 passed.
- `npm run test:invite` — 9/9 passed.
- `npm run test:organization` — 3/3 passed.
- `npm run test:db` — not executed successfully; connection to the local database failed.

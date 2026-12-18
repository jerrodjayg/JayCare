# JayCare

JayCare is an AI-powered **post-visit care platform** for healthcare providers.
It works alongside an existing EHR (not a replacement) to turn clinical
documentation into patient-friendly visit summaries and provide a safe,
grounded AI assistant for follow-up questions. Providers always retain final
approval over anything sent to patients.

> ⚠️ Handles healthcare-related information. Treat all patient data as highly
> sensitive. See [`SECURITY_GUIDELINES.md`](./SECURITY_GUIDELINES.md) and
> [`CLAUDE.md`](./CLAUDE.md) before contributing.

## Tech stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Supabase** (`@supabase/ssr`) — Postgres, Auth, Row Level Security
- Custom CSS design-token system in `app/globals.css` (light/dark themes).
  Tailwind v4 is installed but not currently in use.

> This project runs a non-standard Next.js version with breaking changes from
> what's in most training data (e.g. Middleware is renamed to **Proxy**, request
> APIs like `cookies()` are async-only). Read `node_modules/next/dist/docs/`
> before writing App Router code — see [`AGENTS.md`](./AGENTS.md).

## Current state

- **Marketing landing page** at `/` (`app/page.tsx`).
- **Auth foundation (Sprint 1):** email/password sign-up, login, logout, and
  session persistence via Supabase Auth.
  - `/login`, `/create-account` — temporary functional auth pages.
  - `/provider/dashboard` — organization-scoped visits with search and summary-status filters.
  - `/provider/visits/[visitId]` — protected patient/visit details, source notes, and saved summary.
- **Protected routes** enforced in two layers: an optimistic redirect in the
  Proxy plus an authoritative server-side check in the page (via the DAL).

Auth logic is intentionally kept separate from the UI (Server Actions + a Data
Access Layer) so the designer can replace the temporary screens later.

The provider workspace reads the existing database and works with the local
synthetic fixtures. It includes no-membership, empty, loading, error, and
unavailable-page states. See the provider-workspace section of
[`docs/Frontend_Architecture.md`](./docs/Frontend_Architecture.md) for demo setup
and authorization details.

Still to come: visit creation/import, AI summary generation, editing/approval,
delivery, and the patient view. A backend RAG prototype exists but is not wired
into patient chat. The isolated Epic sandbox launch remains separate from the
provider workflow. See [`docs/epic-visits.md`](./docs/epic-visits.md).

## Synthetic follow-up demo

In development, open [After the visit](http://127.0.0.1:3000/demo/escalation)
to compare a supported answer with missing information, conflicting dates,
clarification, scheduling and urgent guidance. Try **Medication** and **Add
to mock inbox**. It runs on fictional prompts only. Nothing reaches a clinic.
The demo page returns 404 in production.

See [Evidence and escalation](./docs/Evidence_and_Escalation.md) for the
AI-01 through AI-05 deliverables, evaluation results and limitations.

## Getting started

```bash
npm install
```

Create a `.env.local` from the template and fill in your Supabase project values
(Supabase Dashboard → Project Settings → API):

```bash
cp .env.example .env.local
```

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
```

Both are the client-safe **publishable** credentials. The Supabase **secret /
service-role** key must never be used in the frontend or placed in a
`NEXT_PUBLIC_` variable. `.env.local` is gitignored — never commit real secrets.

Then run the dev server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run dev` — start the development server (Turbopack)
- `npm run build` — production build
- `npm run start` — serve the production build
- `npm run lint` — run ESLint
- `npm run test:provider` — provider query and display-rule tests with isolated fetches
- `npm run test:provider:integration` — read-only checks against the local synthetic database
- `npm run test:unit` — RAG, evidence, scoring, routing and mock inbox tests
- `npm run rag:evidence -- --details` — reproduce the synthetic retrieval comparison and score the saved response audit
- `npm run rag:evidence:generate` — optionally collect fresh, ungraded synthetic responses using local Ollama

## Project structure

```
app/
  auth/actions.ts              # Server Actions: sign in / sign up / sign out
  login/, create-account/      # temporary auth pages
  provider/dashboard/          # protected, organization-scoped visit list
  provider/visits/[visitId]/    # patient details, source notes, and saved summary
  layout.tsx, page.tsx         # root layout + landing page
  globals.css                  # global styles + design tokens
components/auth/AuthForm.tsx   # presentational auth form
components/provider/          # provider shell, status badges, and filterable visit list
utils/provider/               # server context, scoped queries, and display contracts
utils/supabase/                # client / server / proxy (session) / dal (auth checks)
proxy.ts                       # Next.js Proxy (Middleware equivalent)
docs/                          # engineering context & architecture docs
```

## Documentation

- [`docs/JayCare_Engineering_Context.md`](./docs/JayCare_Engineering_Context.md)
  — product overview, user flows, tech stack, RAG pipeline, sprint scope.
- [`docs/Frontend_Architecture.md`](./docs/Frontend_Architecture.md) — folder
  structure, auth data flow, and design decisions.
- [`SECURITY_GUIDELINES.md`](./SECURITY_GUIDELINES.md) — secrets handling, auth
  security, and login-abuse prevention.
- [`CLAUDE.md`](./CLAUDE.md) / [`AGENTS.md`](./AGENTS.md) — engineering operating
  rules and framework-version notes.

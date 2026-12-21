# JayCare Frontend Architecture

**November 23, 2026 update:** The artifact workspace, login continuation and Epic import flow are documented in [Summary_Workspace.md](Summary_Workspace.md). `/login` is now dynamic to support the fixed `next=epic` continuation. The existing visit-document workspace remains separate from the new private `/provider/artifacts` routes.

This guide covers the provider workspace, the synthetic follow-up demo,
the frontend file structure and the authentication flow. Temporary
auth screens are intentionally minimal — the designer replaces them later, so
**auth logic is kept separate from presentation**.

> Framework note: JayCare runs **Next.js 16** (App Router) with **React 19**.
> Next.js 16 renames Middleware to **Proxy** and makes the request APIs
> (`cookies()`, `headers()`) async-only. Read `node_modules/next/dist/docs/`
> before relying on any App Router convention (see `AGENTS.md`).

---

## Folder structure

```
app/
  demo/escalation/        # Development-only synthetic questions and mock staff inbox
  auth/
    actions.ts            # "use server" — signInAction / signUpAction / signOutAction
  create-account/
    page.tsx              # /create-account (static) — renders <AuthForm mode="signup" />
  login/
    page.tsx              # /login (static) — renders <AuthForm mode="login" />
  provider/
    layout.tsx             # Provider metadata; page-level auth remains authoritative
    provider.module.css    # Responsive provider shell, list, and document styles
    dashboard/
      page.tsx            # Organization-scoped visit list
    visits/[visitId]/
      page.tsx            # Authorized visit, patient details, source notes, saved summary
    loading.tsx, error.tsx, not-found.tsx  # Non-sensitive route fallbacks
  invite/
    [token]/              # Public invite lookup + customer account onboarding
  internal/
    layout.tsx            # Public pass-through boundary for internal routes
    login/                # /internal/login public email/password entry point
    (protected)/
      layout.tsx          # UUID-authorized internal shell/sidebar boundary
      organizations/new/  # /internal/organizations/new protected page
  layout.tsx              # root layout
  page.tsx                # / marketing landing (existing)
  globals.css             # global styles + design tokens (existing)

components/
  auth/
    AuthForm.tsx          # "use client" — presentational email/password form
  provider/
    ProviderShell.tsx     # Server-rendered navigation, organization selection, logout
    VisitList.tsx         # Client-side search/status filtering over minimal list data
    StatusBadge.tsx       # No summary / draft saved / sent display

utils/
  provider/
    data.ts               # Server-only request context: verified user + current memberships
    queries.ts            # RLS-enforced organization, visit, and document reads
    types.ts, presentation.ts  # Minimal display contracts, dates, and status labels
  supabase/
    client.ts             # browser Supabase client (existing)
    server.ts             # server Supabase client, cookie-aware (existing)
    proxy.ts              # updateSession(): refresh session + optimistic route redirects
    dal.ts                # DAL: getUser() / requireUser() / requireInternalAdmin()

proxy.ts                  # root Proxy (Next.js "middleware" equivalent) — delegates to updateSession
.env.example              # required env var template (no secrets)
```

### Why this layout

- **`utils/` not `lib/`.** The repo already established `utils/supabase/*`, so
  new server helpers live alongside it rather than introducing a parallel
  `lib/` tree. Consistency over convention-from-tutorials.
- **`components/` at the root.** Shared, reusable UI lives outside `app/` so it
  is not confused with route segments. `components/auth/` groups auth UI; add
  `components/ui/` for shared primitives as they appear.
- **Auth logic is separate from UI.** All authentication behavior lives in
  Server Actions (`app/auth/actions.ts`) and the DAL (`utils/supabase/dal.ts`).
  `AuthForm.tsx` is purely presentational and calls the actions. The designer
  can rebuild the form markup/styles without touching auth behavior.
- **Route groups deferred.** Groups like `(auth)` / `(marketing)` were
  considered but skipped for now — the flat segment layout is simpler for three
  temporary pages. Revisit when provider/patient areas grow their own layouts.
- **The provider layout only supplies metadata.** See "Protected routes" — layouts do
  not re-render on client navigation, so the authoritative check lives in the
  page, not a layout.

---

## Authentication flow

Auth is handled by **Supabase Auth** via `@supabase/ssr` (email/password). We
follow Supabase's recommended server-side flow rather than relying on
client-only state.

```
Create account / Login (Server Actions)
  Browser: <AuthForm> (client component)
    └─ <form action={signUpAction | signInAction}>
         ↓ (form submit → Server Action, runs on server)
  Server: app/auth/actions.ts
    ├─ validate + sanitize inputs
    ├─ supabase.auth.signUp() / signInWithPassword()
    ├─ Supabase sets the session cookies on the response
    └─ redirect("/provider/dashboard")   // or return {error}/{message} to the form

Every request
  proxy.ts → utils/supabase/proxy.ts updateSession()
    ├─ supabase.auth.getUser()  // refreshes the session cookie
    ├─ if no user  & path is /provider/* → redirect to /login   (optimistic)
    └─ if  user    & path is auth page   → redirect to /provider/dashboard

Protected page render
  app/provider/dashboard/page.tsx
    └─ await requireUser()  // authoritative: getUser() server-side, redirect if none

Logout
  <form action={signOutAction}> → supabase.auth.signOut() → redirect("/login")
```

### Session persistence

The session lives in cookies managed by `@supabase/ssr`. The current clients use
the library defaults, including `httpOnly: false`, so these cookies are readable
by browser JavaScript. The Proxy refreshes the session through `getUser()`, and
protected server reads independently verify the user. The earlier description
of staff-session cookies as HttpOnly was incorrect; this documentation correction
does not change authentication behavior. The separate Epic transaction cookie
does explicitly use HttpOnly.

---

## Protected routes (defense in depth)

Two layers, deliberately:

1. **Proxy — optimistic gate.** `updateSession()` reads the session and
   redirects unauthenticated users away from `/provider/*` (and authenticated
   users away from the auth pages). It is fast and centralizes redirects, but is
   treated as a first line of defense only — it must not be the sole check.
2. **Page/DAL — authoritative check.** `/provider/dashboard` calls
   `requireUser()`, which runs `supabase.auth.getUser()` server-side (validates
   the token with Supabase) and redirects to `/login` if there is no session.

**Why not check in a layout?** Per Next.js guidance, layouts do not re-render on
client-side navigation (partial rendering), so an auth check placed only in a
layout would be skipped on some navigations. The authoritative check therefore
lives close to the data — in the page (via the DAL) — and will be reused by
every future protected page.

---

## Provider workspace: first demo milestone

`/provider/dashboard` lists the selected organization's most recent 100 visits,
ordered by visit date and ID. If more visits exist, the page explicitly states
that limit. Counts, search, and status filters apply to that displayed list.
Search stays in React state; patient names and visit reasons are not copied into
query strings, localStorage, or analytics. There is no silent fixture fallback:
the pages always read the configured database as the signed-in staff user.

`getProviderContext()` calls `requireUser()` before querying the current user's
`organization_members`. React `cache` deduplicates this work within a request
only. Users without membership see an invitation guidance screen and no clinical
query runs. Multiple memberships expose an organization selector. An explicitly
requested organization must match a current membership; an invalid selection
does not silently select another organization.

`/provider/visits/[visitId]` verifies the UUID and looks up the visit within the
user's memberships. Patient and organization IDs are then derived from that
authorized row. Source and summary reads each filter by organization, patient,
and visit, in addition to database RLS. Malformed, missing, and unauthorized
visits share the same unavailable-page UI. Upstream query errors become a
generic retry screen rather than an empty workspace or raw database error.
The error boundary uses Next.js 16.2's `unstable_retry` to re-fetch failed server
content, and its sign-in recovery action signs out before returning to login.

The dashboard sends only visit IDs, patient names, dates, titles, and summary
status to its filtering component. The detail page renders date of birth,
original notes, and any saved summary on the server. Text uses React escaping;
the RAG `visit_summary` mirror is excluded from the document list to avoid
displaying the same summary twice. Provider pages have no-index metadata,
no-referrer headers, and private/no-store cache headers. Visit links disable
prefetching so clinical detail loads when the provider opens the visit.

Status reflects the current schema: no summary row means **No summary**, a row
without `sent_at` means **Draft saved**, and a row with `sent_at` means **Sent**.
This milestone provides reading and navigation. It does not implement visit
creation, AI generation, editing, approval, delivery, or patient access, and it
does not label an unsent draft as approved.

For the local demo, use the existing synthetic fixture in `supabase/seed.sql`
with the local Supabase stack and `.env.local` pointing at it. The fixture
provides two organizations and separate staff accounts; the first patient has
two visits with different source notes and only one saved draft. No embedding
model or RAG ingestion is needed to view them. The existing seed's local-only
guard remains in force; do not load its known fixture credentials into a hosted
environment. Deploying a populated demo will require separately provisioned
synthetic accounts and data.

Verification commands:

```bash
npm run test:provider
npm run test:provider:integration
```

The first command uses the real Supabase query builder with an isolated fetch
implementation. The integration command requires the running local seeded
database and exercises both staff accounts, clinic isolation, and repeated-visit
isolation through actual RLS. It refuses remote Supabase URLs and performs no
fixture writes. Browser checks should additionally cover login/logout, search,
status filters, direct unauthorized URLs, refresh, and desktop/mobile layouts.
Also verify no-membership/empty states, recovery after a temporary read failure,
logout from the error screen, and HTML-like notes rendered as plain text. These
states can be exercised with isolated test responses without altering fixtures.

## Synthetic questions and mock staff inbox

`/demo/escalation` is a development-only page. A Server Component returns
`notFound()` in other builds. The ordinary session proxy still runs on page
requests. There is no sign-in requirement or visit query for this route.
The interactive component and its CSS module live beside the page.

The Client Component imports seven fictional prompts, one fictional approved
revision and the pure evidence and routing functions. It keeps the active
prompt ID and a deduplicated list of requested prompt IDs in React state.
Only supported quotations appear as answers. An optional summary reveals the
source lines, including both sides of the deliberate conflict. Routine and
unsupported requests require an explicit click. Urgent guidance never offers
a request. Reloading or resetting clears the mock inbox.

No patient data, free-text entry, messaging adapter, persistence, or staff
access is involved. Keep the fixtures fictional even in a production build,
which can include the static JavaScript assets. See the
[routing contract and demo walkthrough](./Evidence_and_Escalation.md).

## Internal JayCare authorization

Customer organization access and JayCare internal access are deliberately
separate authorization systems:

```
Customer staff: auth.users -> staff_profiles -> organization_members
Internal staff: auth.users -> internal_admins
```

`public.internal_admins` contains only an Auth user UUID. A row's existence
grants internal access; deleting it revokes that access. Runtime authorization
never compares email addresses, and customer organization roles (including an
organization `admin`) never grant internal access.

The Proxy performs only an optimistic authentication redirect for protected
`/internal/*` routes and explicitly leaves `/internal/login` public. Logged-out
internal-route requests are sent to `/internal/login`. A Next.js route group
keeps the public login outside the guarded shell without changing URLs:
`app/internal/(protected)/layout.tsx` calls the server-side DAL guard
`requireInternalAdmin()` before rendering protected children. The guard
verifies the Supabase Auth user and calls `public.is_internal_admin()`, which
derives the current identity from `auth.uid()` and returns only a boolean.

The internal login Server Action authenticates with
`supabase.auth.signInWithPassword()`, then calls the same zero-argument database
helper. A `true` result redirects to `/internal/organizations/new`. A false
result signs out only the current session and returns an access-denied message;
other devices are not revoked. Failed
credentials return a generic error, and raw Supabase errors are never sent to
the browser. An already-authenticated internal admin visiting the login page is
redirected to the organization page. No email value, role, permission, or
customer organization membership participates in internal authorization.

Because layouts do not re-run on every client navigation and cannot protect a
mutation endpoint by themselves, every future internal page data load, Server
Action, and Route Handler must also call `requireInternalAdmin()` close to the
privileged work.

The first internal administrator is bootstrapped once by resolving an existing
Supabase Auth account's email to its UUID in a trusted administrative context.
The email is not stored in `internal_admins` and is not used after bootstrap.

### Internal organization creation

`/internal/organizations/new` uses the internal sidebar and JayCare design
tokens. Both the page and its privileged Server Action call
`requireInternalAdmin()`; the layout remains a shared boundary, not the only
authorization check.

The creation flow is:

```
Internal JayCare admin
  -> requireInternalAdmin()
  -> validate and normalize required fields; address line 2 is optional
  -> generate a cryptographically secure raw invite token on the server
  -> SHA-256 hash the token
  -> create_organization_with_invite(...) PostgreSQL function
       -> insert organizations row
       -> insert organization_invites row with hash only
       -> commit both, or roll back both
  -> return the raw /invite/<token> URL once for copying
```

The database function is a narrow `SECURITY DEFINER` transaction boundary. It
derives the caller from `auth.uid()` through `is_internal_admin()`, has an empty
`search_path`, is executable only by `authenticated`, and returns only the new
organization UUID. Direct browser inserts remain unavailable.

Each rendered form receives a random UUID submission identifier. A private,
non-browser-readable ledger and transaction-scoped advisory lock make that
identifier idempotent, so concurrent or replayed action requests cannot create
another organization or invite. The ledger row commits and rolls back with the
organization and invite.

The organization exists immediately, before onboarding. Email delivery is not
implemented. The raw invite token is never stored and does not survive a page
refresh.

### Customer organization invite acceptance

`/invite/[token]` is public so a logged-out recipient can open it. The dynamic
page validates the base64url token shape and hashes the raw token with SHA-256
in server-only code. `public.get_organization_invite(...)` receives only the
digest and returns only the existing organization name and invited recipient
email. Neither value comes from query parameters or editable form fields.

The form collects first name, last name, phone number, password, and password
confirmation. Its Server Action resolves the invite again, then first attempts
`signInWithPassword()` with the database-resolved invited email. That safely
supports an existing Auth account when the recipient supplies its password. If
sign-in fails, the action attempts `signUp()` with the same database-resolved
email. Supabase deliberately obscures whether a no-session signup response is a
new, confirmation-pending account or an existing account whose password was
incorrect, so the page gives both safe next steps without disclosing account
existence. With email confirmation enabled, the recipient confirms a new
account, returns to the same link, and signs in with the password they chose.

After Supabase Auth establishes the session,
`public.accept_organization_invite(...)` locks and revalidates the invite,
derives the caller from `auth.uid()`, compares the corresponding `auth.users`
email to `organization_invites.recipient_email`, preserves an existing staff
profile or creates one when absent, inserts one `admin` organization
membership, and deletes the invite in one PostgreSQL transaction. A duplicate
membership is rejected without consuming the invite. Invites expire seven days
after creation; lookup and acceptance both reject an expired row. After
success, the same link no longer resolves and the user is redirected to
`/provider/dashboard`.

The Auth API cannot participate in the PostgreSQL transaction. If Auth account
creation succeeds but database finalization fails, the invite remains and the
authenticated user can retry. Invite acceptance never creates an organization
and never writes `internal_admins`; customer access remains UUID-based through
`staff_profiles` and `organization_members`.

The high-entropy invite URL is itself the onboarding bearer credential and is
expected to be delivered only to the invited recipient. The route sends
`Referrer-Policy: no-referrer` and `Cache-Control: private, no-store, max-age=0`.
Production proxy, hosting, and observability configuration must also redact
`/invite/*` request paths because application response headers cannot prevent an
upstream access logger from recording the initial URL.

## Styling

The app uses a hand-rolled **CSS design-token system** in `app/globals.css`
(`--primary`, `--ink`, `--surface-card`, radii, shadows, spacing scale, plus the
light/dark `[data-theme]` overrides) and the shared `.btn` classes. Fonts are
declared with `next/font/google` in `app/layout.tsx` and exposed as
`--font-heading` (Barlow) / `--font-body` (Inter).

**The token values, type scale, and colour roles are specified in
[JayCare_Design_System.md](./JayCare_Design_System.md)** — read it before
changing anything visual. It also records deliberate deviations and the
contrast tradeoff in the current white CTA labels.

Auth pages reuse those tokens; a small `AUTH PAGES` block adds `.auth-wrap` /
`.auth-card` / `.auth-field` etc. Tailwind v4 is installed but currently unused
across the app; we did not activate it to avoid running two styling systems in
parallel. The auth screens are functional placeholders for the designer.

---

## Environment variables

See `.env.example`. Copy it to `.env.local` (gitignored) and fill in:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `APP_BASE_URL` (server-only origin used to construct the one-time invite URL)

`APP_BASE_URL` must use HTTPS except for loopback local-development origins.

Both are the client-safe **publishable** credentials and are intentionally
exposed to the browser. The Supabase **secret/service-role** key is not used by
the frontend and must never be placed in a `NEXT_PUBLIC_` variable. See
`SECURITY_GUIDELINES.md`.

---

## Running & verifying locally

```
npm install
# create .env.local from .env.example with your Supabase project values
npm run dev
```

Manual test checklist (Sprint 1 definition of done):

- Create an account at `/create-account`.
- Log in at `/login`; invalid credentials show an inline error.
- After login you land on `/provider/dashboard` and stay signed in across a
  refresh.
- Visiting `/provider/dashboard` while logged out redirects to `/login`.
- Logging out ends the session and blocks `/provider/dashboard` again.
- Visit `/internal/login` while logged out and sign in with an internal account.
- Confirm a UUID listed in `internal_admins` reaches
  `/internal/organizations/new`, while a valid non-internal account is signed
  out and denied.

> Note: end-to-end auth testing requires a configured Supabase project and a
> running dev server; it cannot be exercised from the build alone.

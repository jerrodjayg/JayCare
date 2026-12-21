# JayCare Security Guidelines

## Epic artifact workspace update — November 23, 2026

See [docs/Summary_Workspace.md](docs/Summary_Workspace.md) for the current access and encryption boundaries. Epic launch sessions are bound to a verified JayCare user and administratively verified active sandbox connection. Saved artifacts are owner-private and require current organization membership and non-revoked connection/registration access. Server-only privileged clients have narrow encrypted-session, artifact insertion and validated summary-write responsibilities; normal reads use the caller's RLS client. This supersedes older blanket statements prohibiting all service-role use. Artifact snapshots and summaries use an independent server-only encryption key and separate authenticated contexts. Drafts are not indexed or delivered; approval never sends patient information.

JayCare handles healthcare-related information. Every engineer must treat
patient data as highly sensitive by default and design features with security
and privacy as first-class requirements. This document covers secrets handling,
environment variables, authentication security, login-abuse prevention, and
additional standards. It is a living document — extend it as the platform grows.

---

## 1. Supabase secrets

Supabase exposes two very different kinds of API keys. Confusing them is the
single most common way to leak a database.

### Publishable key (client-safe)

- In this project: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- This is Supabase's newer **publishable** key — the successor to the legacy
  **anon** key. (If you read older tutorials referring to the "anon key", the
  publishable key is its modern equivalent.)
- It is **designed to be used in the browser**. It carries no elevated
  privileges: every request made with it is still constrained by
  **Row Level Security (RLS)** policies on your tables.
- It is safe to ship in frontend code and expose via a `NEXT_PUBLIC_` variable.
- Because it is public, its safety depends entirely on RLS being correctly
  configured. **A missing or permissive RLS policy turns a "safe" key into a
  full data breach.** Enable RLS on every table that holds user or patient data.

### Secret / service-role key (server-only, never exposed)

- This is Supabase's **secret** key — the successor to the legacy
  **service-role** key.
- It **bypasses Row Level Security** and can read and write any row in the
  database. It is effectively database-admin.
- Rules, without exception:
  - **Never** expose it to the browser.
  - **Never** put it in a `NEXT_PUBLIC_` variable (that prefix ships the value
    to the client bundle).
  - **Never** commit it to Git (it is covered by the `.env*` ignore rule, but do
    not rely on that alone — never paste it into tracked files, code, or logs).
  - Use it **only** in trusted server-side code (Server Actions, Route Handlers,
    backend services) for operations that legitimately need to bypass RLS.
- JayCare's frontend does **not** currently use a secret key, and it should stay
  that way unless a specific server-only need arises — in which case it is added
  as a non-`NEXT_PUBLIC_` server variable and reviewed.

### If a key is ever leaked

Rotate it immediately in the Supabase dashboard (Project Settings → API), then
audit access logs. Treat a leaked secret key as a potential PHI breach and
follow the incident/compliance process.

---

## 2. Environment variables

- **Where secrets belong:** in environment variables loaded from `.env.local`
  (local development) or the deployment platform's encrypted secret store
  (production). Never in source code.
- `.env.local` is **gitignored** and must never be committed. Use
  `.env.example` (committed, placeholders only) to document which variables are
  required.
- **The `NEXT_PUBLIC_` prefix is a publishing decision, not a convenience.** Any
  variable with that prefix is inlined into the client bundle and is visible to
  anyone. Only put client-safe values behind it. Server-only secrets must have
  **no** `NEXT_PUBLIC_` prefix so they stay on the server.
- **Why never hardcode secrets:**
  - Hardcoded values end up in Git history permanently — deleting them later
    does not remove them from history.
  - They leak through logs, error messages, screenshots, and bundled client
    code.
  - They cannot be rotated without a code change and redeploy.
  - They are shared indiscriminately across all environments (dev/staging/prod)
    instead of being scoped per environment.
- Validate that required env vars are present at startup and fail loudly if
  they are missing, rather than sending `undefined` to a client constructor.

---

## 3. Authentication security

### How Supabase authentication works here

- Auth is handled by **Supabase Auth** through `@supabase/ssr` using
  email/password. Supabase performs password hashing, credential verification,
  and session issuance — we never store or hash passwords ourselves.
- On successful sign-in/sign-up, Supabase sets session cookies through
  `@supabase/ssr`. The current clients use its defaults, including
  `httpOnly: false`: browser JavaScript can read these cookies. Earlier versions
  of this document incorrectly described the staff-session cookies as HttpOnly.
- The **Proxy** (`proxy.ts` → `utils/supabase/proxy.ts`) calls
  `supabase.auth.getUser()` on every request to refresh the session, so the
  session persists across refreshes.
- Server-side checks use `getUser()` (which revalidates the token against
  Supabase), **not** `getSession()` (which only trusts the cookie contents).

### Why protected routes matter

Protected routes ensure only authenticated providers can reach provider-only
areas (e.g. `/provider/dashboard`). Without server-side enforcement, anyone
could navigate directly to a protected URL and potentially view patient data.
JayCare enforces this in **two layers** (defense in depth):

1. **Proxy (optimistic):** redirects unauthenticated users away from
   `/provider/*` before rendering. Fast, centralized, but cookie-only — treated
   as a first line of defense, never the only one.
2. **Page / Data Access Layer (authoritative):** each protected page calls
   `requireUser()`, which verifies the session server-side and redirects to
   `/login` when there is none. Security checks live as close to the data as
   possible.

> Layouts are **not** used as the sole auth gate: Next.js layouts do not
> re-render on every client navigation, so a check placed only in a layout can
> be skipped. Keep the authoritative check in the page/DAL.

### Why auth logic stays separate from UI

- Authentication logic lives in Server Actions (`app/auth/actions.ts`) and the
  DAL (`utils/supabase/dal.ts`), not inside form components. Benefits:
  - The designer can replace the temporary UI without risk of breaking or
    weakening auth.
  - Security-relevant code is centralized, easy to review, and consistently
    applied — instead of being duplicated across components.
  - Server Actions run only on the server, so credential handling never ships to
    the browser.

### Additional auth rules

- Never log credentials, tokens, session cookies, or full user objects.
- Do not leak whether an email exists (use Supabase's generic
  "invalid credentials" message on login rather than "no such user").
- Enforce a minimum password length (currently 8 characters) at sign-up.
- Always re-check authorization inside Server Actions and Route Handlers — never
  trust that the UI hid a control. Client-side restrictions are UX, not
  security.

---

## 4. Internal JayCare authorization

Internal authorization is independent from customer organization membership:

```
Customer staff: auth.users -> staff_profiles -> organization_members
Internal staff: auth.users -> internal_admins
```

`public.internal_admins` stores only a Supabase Auth user UUID. Runtime checks
call the server-side `requireInternalAdmin()` guard, whose database helper
derives the caller from `auth.uid()` and returns a boolean. Email is permitted
as a Supabase Auth login credential and as a one-time bootstrap identifier for
resolving an Auth account to its UUID; it is not stored in `internal_admins` or
compared during runtime authorization. Removing the UUID row revokes internal
access, and no customer organization role grants internal JayCare access.

The protected internal route-group layout uses this guard as a shared boundary,
but every future privileged Server Action and Route Handler must invoke the same
guard independently before performing work.

`/internal/login` is intentionally outside the protected internal route group.
Its Server Action authenticates with Supabase email/password auth, then checks
`public.is_internal_admin()`. A non-member session is immediately signed out;
cleanup is scoped to the current session, with explicit cookie removal if the
Auth endpoint cannot complete sign-out. Failed credentials produce only a
generic error. Already-authenticated internal
admins are redirected to the protected organization page. Email is an Auth
credential only and is never compared for authorization. Every UUID in
`internal_admins` grants the same access; there is no internal role or
permission hierarchy.

### Privileged organization creation

The `/internal/organizations/new` Server Action calls
`requireInternalAdmin()` before validation or database work. It creates a
32-byte cryptographically random invite token in server-only code, sends only
its SHA-256 digest to PostgreSQL, and returns the raw invite URL only after a
successful transaction. Address line 2 is optional, remains length-limited when
provided, and is stored as `NULL` when omitted. The raw token must never be
logged, stored in the database, analytics, localStorage, or sessionStorage; the
digest must never be returned to the browser.

Organization and invite creation use the narrow
`public.create_organization_with_invite(...)` transaction function. It checks
the caller through `auth.uid()` and `public.is_internal_admin()`, uses
`SECURITY DEFINER` with an empty `search_path`, schema-qualifies relations,
returns only a UUID, and grants execute only to `authenticated`. The function
does not accept a caller UUID, raw token, or email authorization identity.
Direct table writes remain unavailable to browser roles, and a failed invite
insert rolls back the organization insert.

A random per-form UUID is checked under a transaction-scoped advisory lock and
stored in the non-browser-readable
`private.internal_organization_creation_requests` ledger. Replaying the UUID is
rejected before any write, while invite failure rolls the ledger entry back with
the other rows. This identifier is not an authorization credential. Invite URLs
must use HTTPS outside loopback local development because the raw token is a
bearer credential.

### Customer organization invite acceptance

`/invite/[token]` treats the raw URL token as a bearer credential. The token is
validated and SHA-256 hashed only in server-side code; it must never be logged,
stored in browser storage, placed in analytics, or persisted in the database.
The public lookup function receives only the digest and returns only the
organization name and invited recipient email. It never returns the digest.
The route applies `Referrer-Policy: no-referrer` and a private `no-store` cache
policy. Hosting, reverse-proxy, CDN, and observability access logs must redact
`/invite/*` paths because response headers cannot redact the original request
line upstream. Unused invite rows expire seven days after creation, and both
lookup and acceptance enforce that deadline.

The form does not accept an email or organization ID. Supabase Auth sign-in or
signup always uses `organization_invites.recipient_email` resolved from the
token. Before membership creation, the authenticated transaction function
derives the caller from `auth.uid()` and independently compares the normalized
`auth.users.email` with the invite's recipient email. This email comparison is
one-time invite ownership validation; ongoing customer authorization remains
UUID-based through `organization_members`.

Possession of the 256-bit emailed invite URL is the onboarding proof for the
recipient address; `auth.users.email` matching binds the resulting UUID to that
invitation but is not described as an independent inbox challenge. Environments
that enable Supabase email confirmation add a second inbox-control step. Because
Supabase obscures existing-user signup responses, the UI must not claim that a
no-session response proves a new account exists.

Profile creation, `admin` membership insertion, and invite deletion occur in a
single narrow `SECURITY DEFINER` function with an empty `search_path` and
execute permission only for `authenticated`. The function locks the invite,
does not accept a caller UUID, rejects duplicate membership, and never writes
`internal_admins`. Supabase Auth account creation is outside the PostgreSQL
transaction; on database failure, the invite remains available for a safe
retry. Successful acceptance deletes the invite, making replay fail.

---

## 5. EHR integration metadata

EHR integration metadata is separated into two tables with different security
boundaries. `ehr_app_registrations` describes JayCare's vendor-issued app
identity for a vendor environment. `ehr_connections` describes an
organization-specific FHIR endpoint and its independent `pending`, `active`, or
`disabled` lifecycle. One registration may be shared across organizations, and
one organization may have multiple connections.

Both tables have RLS enabled and deny direct browser writes. App registrations
have no browser-readable policy or privilege. Authenticated users receive only
`SELECT` on `ehr_connections`, and its policy requires
`private.is_organization_member(organization_id)` for every visible row.
Customer organization-admin status does not expose registration rows or grant
lifecycle mutation access. Anonymous and unrelated authenticated users receive
no connection metadata. The migration adds no service-role access.

These tables must never contain client secrets, private keys, access tokens,
refresh tokens, credential references, launch-session data, or PHI. FHIR base
URLs are metadata, not credentials, and must not be treated as globally unique
organization identifiers. Future privileged server code must canonicalize and
verify each endpoint and require appropriate HTTPS semantics before activation;
a simplistic SQL regex is not sufficient validation.

Only active connections will eventually be eligible for SMART launches. SMART
launch/callback handling, OAuth and PKCE, credential storage and rotation,
revocation, audit events, launch sessions, FHIR requests, and imports remain
unimplemented and require separate security review. The current schema does not
connect JayCare to an EHR. See `docs/EHR_Integration_Architecture.md` for the
full current boundary.

---

## 6. Login abuse prevention

JayCare does not yet implement rate limiting. This section documents the threats
and gives concrete recommendations for a future sprint. These matter especially
for a healthcare app, where an account compromise can expose PHI.

### Threats

- **Brute-force attack:** an attacker repeatedly guesses the password for a
  single account, often using automated tooling and large password lists.
- **Credential stuffing:** an attacker replays username/password pairs leaked
  from *other* breaches, betting on password reuse. This targets many accounts
  with a few attempts each, so per-account thresholds alone may not catch it.

### Controls

- **Login rate limiting:** cap how many login attempts are allowed in a time
  window, then slow down (add delay) or reject further attempts. Reduces the
  rate at which guesses can be made.
- **IP-based rate limiting:** limit attempts per source IP. Catches a single
  host hammering the login endpoint. Caveat: attackers rotate IPs (botnets,
  proxies), and multiple legitimate users can share an IP (NAT, clinic
  networks) — so use it as one signal, not the only one.
- **Account-based rate limiting:** limit attempts per targeted account
  (regardless of source IP). Catches distributed attacks against one account
  that IP limits would miss.
- **Temporary lockouts:** after N failed attempts, lock the account or require a
  cooldown / step-up (e.g. CAPTCHA or email verification) before more attempts
  are allowed. Use exponential backoff and always allow a legitimate user a
  recovery path (password reset) so lockouts are not a denial-of-service against
  real users.

### Why repeated attempts from the same IP must eventually be limited

An unlimited login endpoint lets an attacker make unlimited guesses at machine
speed. Given enough attempts, weak or reused passwords will eventually be
guessed. Throttling repeated attempts from the same IP raises the cost and time
of an attack by orders of magnitude, makes automated attacks impractical, and
gives monitoring a chance to detect and respond. It also protects backend
resources from being overwhelmed by a flood of auth requests.

### Recommendation for JayCare (future sprint)

- Combine **both IP-based and account-based** limiting (defense in depth), since
  each alone misses a class of attack.
- Prefer enforcing limits **server-side at the edge/Proxy or a Route Handler**,
  backed by a shared store (e.g. Supabase/Postgres or Redis) so limits hold
  across instances — client-side throttling is trivially bypassed.
- Use **exponential backoff + temporary lockout** with a clear user-facing
  recovery path (password reset), rather than permanent lockouts.
- Add **CAPTCHA / bot detection** as a step-up after repeated failures.
- Check Supabase's built-in **auth rate limits and CAPTCHA/attack-protection**
  settings and enable them before building custom logic — do not duplicate what
  the platform already provides.
- **Log auth failures** (without logging credentials) and alert on spikes; a
  surge of failures across many accounts is a credential-stuffing signal.
- Encourage strong passwords and offer **MFA** once the core flows are stable.

---

## 7. Additional security recommendations

These should become part of JayCare's engineering standards:

- **HTTPS everywhere.** Serve all traffic over TLS; cookies use the `Secure`
  flag so they are never sent over plain HTTP.
- **Row Level Security on every table.** Scope all queries to the authorized
  user/patient. Assume the publishable key is public and let RLS be the real
  gate. Never rely on client-side filtering to hide other patients' data.
- **Never leak PHI through side channels.** Keep patient data out of logs,
  analytics events, error messages, stack traces, URLs/query strings, and
  client-side state that isn't strictly needed. Log identifiers, not payloads.
- **Data minimization.** Fetch and return only the fields a view needs (a Data
  Transfer Object pattern), not entire records. Do not store personal/medical
  data you do not need.
- **Validate and sanitize all external input** (form data, query params, API
  payloads, file uploads) on the server, regardless of any client-side checks.
- **Least privilege.** Give every credential, API scope, and DB role the minimum
  access required. Reach for the secret key only when RLS genuinely cannot
  express the rule.
- **Security headers & CSP.** Add a Content-Security-Policy and standard
  security headers to reduce XSS and clickjacking risk.
- **CSRF awareness.** Server Actions and cookie-based auth should use
  `SameSite` cookies; review any state-changing Route Handlers for CSRF
  protection.
- **Dependency hygiene.** Vet new dependencies for maintenance status and known
  vulnerabilities before adding them; keep dependencies patched.
- **Least data in the session/JWT.** Keep only non-sensitive identifiers (user
  id, role) in tokens — never passwords, contact details, or medical data.
- **Review before merge.** Anything touching auth, patient data, or external
  input gets a security review (see `CLAUDE.md` → Post-Change Review).

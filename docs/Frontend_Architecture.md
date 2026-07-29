# JayCare Frontend Architecture

Status: Sprint 1 (frontend foundation). This documents the frontend file
structure, the authentication flow, and the decisions behind them. Temporary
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
  auth/
    actions.ts            # "use server" — signInAction / signUpAction / signOutAction
  create-account/
    page.tsx              # /create-account (static) — renders <AuthForm mode="signup" />
  login/
    page.tsx              # /login (static) — renders <AuthForm mode="login" />
  provider/
    dashboard/
      page.tsx            # /provider/dashboard (dynamic) — protected, server-side auth check
  layout.tsx              # root layout
  page.tsx                # / marketing landing (existing)
  globals.css             # global styles + design tokens (existing)

components/
  auth/
    AuthForm.tsx          # "use client" — presentational email/password form

utils/
  supabase/
    client.ts             # browser Supabase client (existing)
    server.ts             # server Supabase client, cookie-aware (existing)
    proxy.ts              # updateSession(): refresh session + optimistic route redirects
    dal.ts                # Data Access Layer: getUser() / requireUser()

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
- **No `provider/layout.tsx` auth guard.** See "Protected routes" — layouts do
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
    ├─ Supabase sets the session cookie (HttpOnly) on the response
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

The session lives in an **HttpOnly cookie** managed by `@supabase/ssr`. The
Proxy refreshes it on every request (`getUser()`), so sessions survive page
refreshes and server components read a fresh session. This is why the browser
never handles raw tokens in JS.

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

## Styling

The app uses a hand-rolled **CSS design-token system** in `app/globals.css`
(`--primary`, `--ink`, `--surface-card`, radii, shadows, spacing scale, plus the
light/dark `[data-theme]` overrides) and the shared `.btn` classes. Fonts are
declared with `next/font/google` in `app/layout.tsx` and exposed as
`--font-heading` (Barlow) / `--font-body` (Inter).

**The token values, type scale, and colour roles are specified in
[JayCare_Design_System.md](./JayCare_Design_System.md)** — read it before
changing anything visual. It also records the deliberate deviations from the
written spec, including why CTA labels are dark rather than white.

Auth pages reuse those tokens; a small `AUTH PAGES` block adds `.auth-wrap` /
`.auth-card` / `.auth-field` etc. Tailwind v4 is installed but currently unused
across the app; we did not activate it to avoid running two styling systems in
parallel. The auth screens are functional placeholders for the designer.

---

## Environment variables

See `.env.example`. Copy it to `.env.local` (gitignored) and fill in:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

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

> Note: end-to-end auth testing requires a configured Supabase project and a
> running dev server; it cannot be exercised from the build alone.

# JayCare milestone 1: implementation and current app state

Updated: September 13, 2026.

This document explains everything added or changed for the first working
provider-workspace milestone, why it was added, and where the app stands now.
Existing features are identified separately so they are not mistaken for new
work. It also records the earlier requested update to `AGENTS.md`.

## What JayCare is and who uses it

JayCare is intended to help a healthcare organization support patients after
an appointment. The planned workflow is to take visit documentation, generate
a patient-friendly summary, let a provider review and approve it, and make it
available to the patient with an assistant for follow-up questions.

The healthcare organization could be a clinic, hospital, or another care
provider. Its staff use the **provider workspace**. The patient will eventually
use a separate **patient experience**. JayCare also has an **internal admin
area** for JayCare staff who set up customer organizations.

The working version built in this milestone is for provider staff. It lets
them browse visits and read existing documentation and summaries. Patients
cannot yet log in to a patient area or receive a summary through the app.

## Milestone scope and result

Before this milestone, the provider dashboard was a protected placeholder.
It established that a signed-in user could reach the provider area, but did
not give them a usable visit workflow.

The dashboard now reads visits from Supabase for the user's organization.
Staff can search, filter by summary status, and open a visit to see the patient,
source documents, and any saved summary. This provides a working foundation
for adding summary generation and review next.

The first demo uses existing synthetic patients in the local database. These
are real database reads through the authenticated user's permissions; the UI
does not substitute hardcoded records when a request fails. No database schema
changes, new project dependencies, or new AI integrations were needed.

## Features added and why

### Provider dashboard

Route: `/provider/dashboard`.

The dashboard includes:

- The selected organization's name and a provider navigation shell.
- Counts for recent visits, saved draft summaries, and visits without a summary.
- A visit list showing patient name, visit date, visit reason, and summary status.
- Search by patient name or visit reason.
- Filters for all visits, no summary, draft saved, and sent.
- An **Open visit** link for each visit.

This replaces the placeholder with a useful starting point for a care team's
daily work. Counts and filters help staff find visits that still need summaries.
They describe only the displayed list, which is limited to the 100 most recent
visits. If more visits exist, the page states that limit. There is no pagination
yet, and search does not search older records outside this list.

Search and filters run in browser memory over the authorized list already
loaded. Search text is not added to the URL or saved in localStorage. The list
does not load full clinical notes, summary content, or dates of birth.

### Visit detail screen

Route: `/provider/visits/[visitId]`.

The detail screen includes:

- Visit reason, date, and organization.
- Patient name and date of birth.
- Summary status.
- Expandable source documents, including visit notes and discharge instructions.
- A saved summary when one exists, including its saved date.
- A notice that an unsent draft has not been sent to the patient.
- A link back to the visit list for the same organization.

This brings the source documentation and saved summary together so a provider
can understand a visit before the future generation and review workflow is
added. Documents and summaries are currently read-only. The screen displays
stored text with React escaping; it does not interpret notes as HTML.

The RAG pipeline can mirror a saved summary into `visit_sources` with the type
`visit_summary`. The detail query excludes that mirror so the summary appears
once, in the summary section.

### Summary status display

Status is derived from existing database records:

| Database state | Displayed status | Meaning |
| --- | --- | --- |
| No summary row | No summary | No summary has been saved for this visit. |
| Summary exists, `sent_at` is empty | Draft saved | A summary is saved but has no recorded send time. |
| Summary exists, `sent_at` is populated | Sent | The record has a send timestamp. |

These labels prevent a saved draft from being presented as approved or delivered.
The **Sent** filter supports the existing schema; this milestone does not add a
send action or verify delivery to a patient's device.

### Provider shell and responsive styling

Shared navigation includes the JayCare logo, organization name, patient-visits
link, signed-in account, and logout button. An organization selector appears
when the user belongs to more than one organization.

Desktop layouts use a sidebar and visit table. Mobile layouts use a compact
header and stacked visit cards; visit documentation and summary sections also
stack. Styling uses the existing JayCare colors, fonts, spacing, buttons, and
CSS tokens. No separate UI framework was introduced.

Keyboard focus outlines, a skip-to-content link, accessible field labels,
filter state indicators, and reduced-motion styling were included so the
workspace can be navigated beyond mouse-only use.

### Loading, empty, unavailable, and error states

| Situation | Behavior | Why it was added |
| --- | --- | --- |
| Data is loading | Shows a workspace loading message. | Makes route loading visible. |
| User has no organization membership | Explains how to join through an invite. | A new account alone does not grant access to patient data. |
| Organization has no visits | Shows “No visits yet.” | Distinguishes an empty workspace from a failed request. |
| Filters match nothing | Shows “No matching visits” with a clear-filters action. | Helps the user recover from a narrow search. |
| Visit has no notes or summary | Shows explicit empty sections. | Avoids implying that missing records are available. |
| Visit is malformed, missing, or inaccessible | Shows the same unavailable-page screen. | Does not reveal whether another organization's visit exists. |
| A data read fails | Shows a generic error with retry and logout actions. | Allows recovery without displaying upstream database errors. |

The retry action uses Next.js 16.2's `unstable_retry`, which re-fetches failed
server content. The sign-in recovery action actually signs out before returning
to login; linking to login while still authenticated would redirect back to
the dashboard.

## How the data flow works

```text
Provider opens a protected page
  -> existing Proxy checks the session and redirects logged-out users
  -> page calls getProviderContext()
       -> requireUser() independently verifies the signed-in user
       -> reads that user's current organization memberships
       -> creates a cookie-aware Supabase client
  -> dashboard reads the selected organization's visits
     OR detail page finds the requested visit within those memberships
  -> detail reads notes and summary for that visit's organization + patient + visit
  -> page renders the authorized data
```

`getProviderContext()` is server-only. React's `cache()` avoids repeating its
work within one request; it is not a shared cache of patient data across users.

The dashboard reads visit and patient-name fields, then fetches summary status
in one bounded batch. The detail page first finds an authorized visit. It takes
the patient and organization IDs from that row, then reads source documents
and the summary in parallel using all three IDs.

That last step matters when a patient has multiple appointments: opening one
visit must not show notes or medications from another visit for the same person.

### Access and privacy behavior

The new queries use the signed-in user's Supabase client and existing database
Row Level Security (RLS). RLS restricts which rows the account can read. The
application also explicitly scopes its queries to the authorized organization,
patient, and visit. No service-role client is used for provider reads.

Visit IDs and organization selections are validated. A supplied organization
must match a current membership; an invalid choice does not silently fall back
to another clinic. Users with no memberships perform no clinical reads.

Provider routes have private/no-store cache headers, no-referrer headers, and
no-index metadata/headers. Visit links disable prefetching so clinical detail
loads when a provider opens it. Errors expose a generic message, and the new
feature does not add clinical logging or persistent browser storage.

These are protections implemented for this feature, not a claim that the
application is ready to handle real patient data in production.

## Complete file inventory

Paths below are relative to the repository root.

### Pages and styling

| File | Change | Purpose |
| --- | --- | --- |
| `app/provider/dashboard/page.tsx` | Replaced placeholder | Authenticates, selects an authorized organization, loads visits, and renders the dashboard or membership guidance. |
| `app/provider/visits/[visitId]/page.tsx` | Added | Loads an authorized visit and renders patient information, source documents, and saved summary. |
| `app/provider/layout.tsx` | Added | Supplies provider privacy metadata; authentication remains close to page data reads. |
| `app/provider/loading.tsx` | Added | Provides a non-sensitive route loading state. |
| `app/provider/error.tsx` | Added | Provides generic errors, server-data retry, and logout recovery. |
| `app/provider/not-found.tsx` | Added | Provides a common unavailable-page response and return link. |
| `app/provider/provider.module.css` | Added | Styles the shell, dashboard, detail screens, fallbacks, and responsive layouts using existing tokens. |

### Reusable components

| File | Purpose and reason |
| --- | --- |
| `components/provider/ProviderShell.tsx` | Shared server-rendered navigation, organization selector, account information, logout, and membership-message presentation. Keeps dashboard and detail screens consistent. |
| `components/provider/VisitList.tsx` | Interactive list, counts, search, status filters, and empty states. Keeps browser interaction separate from server data access. |
| `components/provider/StatusBadge.tsx` | Shared summary-status display. Keeps labels and visual status consistent across screens. |

### Data and display helpers

| File | Purpose and reason |
| --- | --- |
| `utils/provider/data.ts` | Server-only request context for verified identity, current memberships, and the authenticated Supabase client. Centralizes the provider entry point. |
| `utils/provider/queries.ts` | Organization, bounded visit-list, and scoped detail queries; generic data errors. Keeps authorization-sensitive reads in one testable layer. |
| `utils/provider/types.ts` | Defines organization, visit-list, visit-detail, and status contracts. Makes explicit which fields each screen needs. |
| `utils/provider/presentation.ts` | Status labels, UUID validation, patient initials, document labels, and date formatting. Formats date-only values without shifting the day across time zones. |

### Tests, configuration, and documentation

| File | Change and reason |
| --- | --- |
| `tests/provider-visits.test.ts` | Added 15 tests for query scope, data minimization, invalid input, status/date rules, safe errors, list bounds, and unusual source labels. Uses the real Supabase query builder with isolated fetch responses. |
| `tests/provider-data.integration.test.ts` | Added six read-only tests against the local synthetic database. Verifies actual RLS, both clinics, forged membership arguments, and repeated-visit isolation. Refuses remote Supabase URLs. |
| `package.json` | Added `test:provider` and `test:provider:integration` scripts. No project dependencies were added. |
| `next.config.ts` | Added provider privacy response headers. |
| `README.md` | Updated the current feature list, route map, test commands, and remaining work. |
| `docs/Frontend_Architecture.md` | Updated the file map and documented provider queries, authorization, display rules, demo setup, and verification. |
| `docs/JayCare_Engineering_Context.md` | Corrected the description of staff-session cookies. |
| `SECURITY_GUIDELINES.md` | Corrected the same cookie claim to match installed library defaults. |
| `AGENTS.md` | Earlier requested change: copied the engineering operating rules from `CLAUDE.md` while preserving the Next.js-specific instructions. |
| `docs/Milestone_1_Implementation.md` | This implementation report and current-state snapshot. |

The documentation previously said staff sessions used HttpOnly cookies. The
current Supabase SSR clients use the library default `httpOnly: false`, so
browser JavaScript can read those cookies. The documentation was corrected;
authentication runtime behavior was not changed. The separate Epic OAuth
transaction cookie explicitly uses HttpOnly.

## Existing features reused or already present

The following functionality existed before this milestone:

| Area | Current capability |
| --- | --- |
| Marketing | Landing page at `/` and privacy page at `/privacy`. |
| Authentication | Email/password signup, login, logout, and session persistence. |
| Customer onboarding | Organization invite acceptance at `/invite/[token]`, creating or connecting a staff account to the invited organization. |
| Internal administration | Separate internal login and authorized organization creation, with a generated invite URL. Invite email delivery is not implemented. |
| Database | Organizations, staff membership, patients, visits, source documents, summaries, and existing RLS policies. |
| Synthetic fixtures | Two clinics with separate staff accounts, two synthetic patients, three visits, and one saved draft summary. |
| RAG backend | Ingestion, chunking, embeddings, scoped retrieval, and evaluation code. It is not connected to a patient chat screen. |
| Epic sandbox | Separate SMART launch and callback implementation. The latest documented live attempt reaches token exchange and fails; successful live patient retrieval remains unproven. It does not import visits into this workspace. |

The RAG backend's existence does not mean the patient assistant is complete.
Its architecture document records limitations in grounding/refusal behavior
and evaluation on a small synthetic corpus. See [RAG Architecture](./RAG_Architecture.md).

## Current demo experience

With local Supabase running, the existing synthetic seed loaded, and
`.env.local` pointing to that local stack:

1. Open `/login` and sign in with an existing local fixture account.
2. The first clinic's account sees two visits for one synthetic patient.
3. Search for a visit or filter to the saved draft or the visit with no summary.
4. Open the saved-draft visit to read its notes, discharge instructions, and summary.
5. Open the patient's other visit to see different documentation and no saved summary.
6. Sign out and sign in with the second clinic's account to see its separate patient and visit.
7. Changing the URL to another clinic's visit shows the unavailable-page screen.

### Local fixture login credentials

Sign in at [http://localhost:3000/login](http://localhost:3000/login).

| Organization | Email | Password |
| --- | --- | --- |
| Northside Family Clinic | `rag-staff-a@jaycare.test.invalid` | `jaycare-local-dev` |
| Lakeview Urgent Care | `rag-staff-b@jaycare.test.invalid` | `jaycare-local-dev` |

Start with Northside Family Clinic to explore two visits and one saved draft.
These are public test credentials for the local synthetic fixtures defined in
`supabase/seed.sql`. The seed is guarded for local use. A hosted demo needs
separately provisioned synthetic accounts and records.

To run the application:

```bash
npm run dev
```

Or serve a production build:

```bash
npm run build
npm run start
```

The default app address is `http://localhost:3000`. These commands do not start
or seed Supabase automatically. This milestone was verified locally and was
not deployed as part of the implementation.

## Verification performed

The final implementation passed the production build, TypeScript checks,
targeted provider ESLint checks, and `git diff --check`.

All 108 tests run during handoff passed:

| Test group | Passing tests |
| --- | ---: |
| New provider query/display tests | 15 |
| New local provider integration tests | 6 |
| Existing RAG unit tests | 66 |
| Existing Epic protocol tests | 9 |
| Existing invite validation tests | 9 |
| Existing organization validation tests | 3 |
| Total | 108 |

Browser checks against the production build covered authentication, search,
filters, navigation, clinic isolation, repeated-visit isolation, summary and
empty states, privacy headers, and desktop/mobile layouts down to 320px.
Additional checks used isolated test responses to verify no-membership behavior,
empty documentation, HTML-like text escaping, error recovery, and logout from
the error screen without changing database fixtures.

Independent code and security reviews found three confirmed issues:

- Retry originally cleared the error boundary without re-fetching server data.
- The original error-screen login link kept the session and redirected back to the dashboard.
- An unusual document type such as `__proto__` could resolve to an inherited object property instead of a text label.

All three were fixed and their resolution confirmed by the reviewers. Retry
and logout recovery were also verified in the browser; source-label handling
has a regression test. No remaining security or data-leakage findings were
reported in those reviews.

Repository-wide `npm run lint` still fails on 14 pre-existing
`@next/next/no-html-link-for-pages` errors in `app/privacy/page.tsx`. The new
provider code passes targeted lint. Browser automation and formatting tools
were installed in a temporary folder, not added to project dependencies; the
browser scripts are not a committed project test suite.

## What remains before the complete synthetic MVP

The current app is a working provider browsing experience. It is not yet the
complete appointment-to-patient-summary workflow.

Remaining work includes:

1. **Add visits and documentation through the app.** The workspace currently reads records already present in the database; it has no create/import/upload workflow.
2. **Generate a patient-friendly summary.** Connect source documentation to a generation service, save the result, and handle loading and generation failures.
3. **Provider editing and approval.** Let staff correct a draft and explicitly approve the version intended for the patient. The current display is read-only.
4. **Patient access and delivery.** Build the patient experience and define how the intended patient securely receives and opens a summary.
5. **Follow-up assistant.** Connect a patient chat interface to the RAG backend and resolve its documented grounding limitations.
6. **Hosted demo setup.** Provision synthetic accounts/data for hosting and verify the complete workflow in that environment.

Live EHR integration is separate work and is not required to demonstrate the
first synthetic workflow. The next natural milestone is summary generation
and provider review, with a way to enter synthetic visit documentation if the
demo needs new appointments rather than the existing fixtures.

## Related documentation

- [Frontend Architecture](./Frontend_Architecture.md): implementation and data-flow reference.
- [Engineering Context](./JayCare_Engineering_Context.md): intended product and team context.
- [Design System](./JayCare_Design_System.md): existing visual tokens and conventions.
- [RAG Architecture](./RAG_Architecture.md): assistant backend and known limitations.
- [Epic Sandbox](./epic-sandbox.md): separate integration status and testing history.
- [Security Guidelines](../SECURITY_GUIDELINES.md): repository security guidance.
- [AGENTS.md](../AGENTS.md): coding-agent operating rules.

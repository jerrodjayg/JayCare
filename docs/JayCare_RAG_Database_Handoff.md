# JayCare RAG Database and Backend Handoff

This document summarizes the current JayCare repository specifically for an
engineer building the RAG logic for the AI follow-up chatbot.

It reflects the schema defined by the repository's nine Supabase migrations.
The remote project was not queried or mutated during this review. A local
runtime query could not run because the Supabase CLI attempted to write
telemetry outside the permitted workspace, so deployed database state remains
unconfirmed.

## 1. Current Database Overview

| Table | Purpose and important relationships | RAG relevance |
| --- | --- | --- |
| `organizations` | Tenant root. Current columns include `id`, `name`, `organization_type`, contact/address fields, and `created_at`. The former organization-wide delivery channel was removed. | All knowledge and patient data ultimately belong to an organization. |
| `staff_profiles` | Provider identity profile keyed to `auth.users.id`. | Required by organization membership and uploader/creator foreign keys. |
| `organization_members` | Joins staff users to organizations with `admin` or `member` membership. | This is the principal tenant-authorization source for provider-side retrieval. |
| `patients` | Patient demographics, contact details, language, and communication preference. FK: `organization_id -> organizations`. | Provides patient-level facts, but not detailed clinical visit facts. |
| `visits` | One visit for a patient and organization. Important columns: `patient_id`, `organization_id`, `created_by`, `external_visit_id`, `visit_date`, `summary_title`. | Root scope for visit-specific retrieval. Contains only minimal structured visit facts. |
| `visit_sources` | Raw source material attached to a visit. Columns: `source_type`, `source_text`, plus organization/patient/visit IDs. | Stores visit documents or notes before chunking. |
| `summaries` | One generated summary per visit. Columns include `content`, `generated_at`, `sent_by`, `sent_at`, and `delivery_channel`. | `content` is directly usable as context, although it is not embedded or chunked. |
| `organization_sources` | Full organization-owned knowledge documents. Includes `source_type`, `title`, `source_text`, `uploaded_by`. | Parent document for organization-level retrieval. No approval/status field exists. |
| `organization_chunks` | Chunks of `organization_sources`. Columns: `content`, nullable `embedding`, `chunk_index`. | Intended vector-search corpus for organization knowledge. |
| `document_chunks` | Chunks of `visit_sources`. Carries organization, patient, visit, and source IDs plus `content`, nullable `embedding`, and `chunk_index`. | Intended visit-document vector-search corpus. |
| `conversations` | Conversation tied to exactly one visit. Carries organization, patient, and visit IDs. | Chat thread and retrieval scope. |
| `messages` | Messages belonging to a conversation. `sender` is restricted to `patient`, `assistant`, `staff`, or `system`. | Stores questions and generated responses. |
| `message_sources` | Associates a message with a polymorphic chunk ID. `source_scope` is `visit` or `organization`; `relevance_score` is nullable and limited to `0-1`. | Intended source-attribution record for assistant answers. |
| `patient_access` | Stores a hashed access token associated with one patient visit. | Likely intended to mediate patient access, but authenticated browser roles have no direct privileges and no token-resolution function exists. |

Primary schema sources:

- [Core organization schema](../supabase/migrations/20260723193527_create_core_organization_schema.sql)
- [Visit and summary schema](../supabase/migrations/20260724152650_create_visit_summary_access_schema.sql)
- [RAG schema](../supabase/migrations/20260724160243_create_rag_knowledge_schema.sql)
- [Conversation schema](../supabase/migrations/20260724174403_create_conversation_schema.sql)

## 2. Current Relationship Map

```text
auth.users
|-- staff_profiles
|   |-- organization_members -- organizations
|   |-- visits.created_by
|   `-- organization_sources.uploaded_by
`-- internal_admins                  # unrelated internal JayCare access

organizations
`-- patients
    `-- visits
        |-- visit_sources
        |   `-- document_chunks
        |-- summaries                # maximum one per visit
        |-- patient_access
        `-- conversations            # maximum one per visit
            `-- messages
                `-- message_sources
                    |-- source_scope='visit'
                    |   `-- intended document_chunks reference
                    `-- source_scope='organization'
                        `-- intended organization_chunks reference

organizations
`-- organization_sources
    `-- organization_chunks
```

Composite foreign keys on visit-dependent tables ensure their
`organization_id`, `patient_id`, and `visit_id` values identify the same visit.

## 3. Existing RAG Infrastructure

### Already exists

- pgvector extension declaration.
- Raw visit-source and organization-source tables.
- Visit and organization chunk tables.
- Nullable vector columns.
- Parent-source relationships and ordered `chunk_index` values.
- Tenant identifiers copied onto chunks.
- Conversation, message, and attribution tables.
- Tenant RLS policies for authenticated organization staff.
- Database constraints preventing cross-organization parent relationships.
- Documentation identifying Claude and grounded retrieval as intended
  architecture.

### Does not exist yet

- Document parsing or ingestion pipeline.
- Chunking implementation.
- Embedding generation.
- A selected embedding model or dimension.
- Vector indexes.
- Similarity-search SQL functions/RPCs.
- Retrieval orchestration.
- Source ranking or reranking logic.
- Claude SDK, Claude API client, prompts, or chat endpoint.
- Summary-generation logic.
- Organization-knowledge approval workflow.
- Patient chat authentication/token-resolution logic.
- RAG evaluation, grounding checks, or clinical escalation implementation.
- Runtime validation of polymorphic `message_sources.chunk_id`.

The engineering document describes intent, not completed runtime behavior. See
the [RAG section](./JayCare_Engineering_Context.md#retrieval-augmented-generation-rag).

## 4. Retrieval Sources JayCare Intends to Use

### 1. Visit-specific factual information

`patients` provides demographics and `visits` provides the visit date, external
ID, creator, and optional title. There are no structured diagnosis, medication,
test-result, imaging, discharge-instruction, or follow-up tables. Those
clinical facts can currently exist only as unstructured
`visit_sources.source_text`, summary content, or external data not represented
here.

### 2. Visit summary

`summaries.content` is nonblank text and can be included directly in the
prompt. It has no embedding and is not connected to `message_sources`, so
direct summary attribution is not currently modeled.

### 3. Visit documents

`visit_sources.source_text -> document_chunks.content/embedding` provides the
intended ingestion and retrieval structure. Runtime chunking and embedding are
missing.

### 4. Approved organization information

`organization_sources -> organization_chunks` supports tenant-specific
knowledge. However, there is no `approved`, `status`, `published_at`, version,
or reviewer field. The database therefore cannot currently distinguish
approved knowledge from merely uploaded knowledge.

## 5. Tenant and Security Model

RLS is enabled on all public patient, visit, knowledge, conversation, and
message tables. Policies are defined in the
[tenant RLS migration](../supabase/migrations/20260724181426_add_tenant_rls_policies.sql).

Authorization is:

```text
auth.uid()
-> staff_profiles
-> organization_members
-> private.is_organization_member(organization_id)
```

Important behavior:

- Authenticated staff can access patient/RAG rows only when they belong to that
  row's organization.
- Membership grants access across the whole organization; it is not restricted
  to visits created by that user.
- RLS prevents cross-organization retrieval, but it does not prevent
  accidentally mixing two visits within the same organization. Retrieval must
  explicitly filter the requested `visit_id`, associated `patient_id`, and
  `organization_id`.
- `private.is_organization_member`, `private.is_organization_admin`, and
  `private.shares_organization_with_user` are `SECURITY DEFINER`, use an empty
  `search_path`, derive the caller from `auth.uid()`, and are executable only by
  `authenticated`.
- `patient_access` has RLS enabled but no browser-role grants or applicable
  policies. It is intentionally not directly accessible.
- No service-role client currently exists in application code. The existing
  server client uses the publishable key and the authenticated user's cookies,
  preserving RLS.
- Patient data and retrieved prompt content must not be logged, placed in URLs,
  analytics, or raw error responses, per
  [SECURITY_GUIDELINES.md](../SECURITY_GUIDELINES.md).

A current integrity gap is `message_sources`: its `chunk_id` has no foreign key
to either chunk table. Its policy verifies access to the associated
message/conversation but does not confirm that the cited chunk belongs to the
same organization or visit. The migration comment delegates that validation to
backend logic, but no such backend logic currently exists.

RAG retrieval must never cross organizations or mix unrelated visits within an
organization.

## 6. Conversation Model

`conversations.visit_id` is unique, so the schema allows exactly zero or one
conversation per visit.

```text
visit
-> conversation
-> ordered messages
-> cited chunks through message_sources
```

`messages.created_at` supports chronological ordering. Messages are effectively
append-oriented for authenticated users: they have `SELECT` and `INSERT` grants
but no `UPDATE` or `DELETE` grants.

`message_sources` is intended to record which chunks supported an answer and an
optional relevance score. To display an original source, the application would
resolve:

```text
message_sources.chunk_id
-> document_chunks.visit_source_id
-> visit_sources

or

message_sources.chunk_id
-> organization_chunks.organization_source_id
-> organization_sources
```

Limitations:

- The chunk relationship is polymorphic and unenforced.
- The primary key is `(message_id, chunk_id)`, not
  `(message_id, source_scope, chunk_id)`.
- Summary and structured-fact citations are not represented.
- Score meaning and ranking algorithm are undefined.
- No conversation/chat API exists; this is currently schema-only.

## 7. Summary Model

Each summary belongs to an exact organization/patient/visit combination, and
`unique (visit_id)` enforces one summary per visit.

Important constraints:

- `content` must be nonblank.
- `sent_by` and `sent_at` must either both be set or both be null.
- `sent_at` cannot precede `generated_at`.
- `delivery_channel text NOT NULL DEFAULT 'sms'`.
- Allowed delivery channels are `sms`, `email`, and `both`.
- The constraint is `summaries_delivery_channel_check`.

Summary text is directly usable as retrieved context. It is not embedded,
chunked, versioned, or directly citable through `message_sources`. See the
[delivery-channel migration](../supabase/migrations/20260808225928_move_delivery_channel_to_summaries.sql).

## 8. Organization Knowledge Model

```text
organizations
-> organization_sources
-> organization_chunks
```

`organization_sources` stores the complete source text and provenance fields
such as title, source type, uploader, and creation time.
`organization_chunks` stores ordered text chunks and optional embeddings.

The composite foreign key prevents a chunk from claiming an organization
different from its source. RLS permits access only to members of that
organization.

Missing pieces include ingestion, approval state, chunking, embedding, vector
search, deletion/versioning behavior, and invalidation or re-embedding when
source text changes.

## 9. Visit Document Model

```text
visits
-> visit_sources
-> document_chunks
```

`visit_sources` stores raw text directly; there is no file path, storage-object
ID, MIME type, filename, parser state, checksum, or ingestion status.
Consequently, the current "document" model represents extracted text rather
than an uploaded file lifecycle.

`document_chunks` repeats organization, patient, and visit IDs and has a
composite foreign key to `visit_sources`. This strongly prevents attaching a
chunk to the wrong visit at the relational level.

Chunking and embedding logic do not exist. `source_type` is free-form text
constrained only to be nonblank.

## 10. Current Supabase / pgvector Details

- pgvector: declared with `create extension if not exists vector`.
- Vector columns:
  - `organization_chunks.embedding vector`
  - `document_chunks.embedding vector`
- Dimensions: not specified.
- Nullability: both embeddings are nullable.
- Vector indexes: none.
- Distance operator: none encoded.
- Similarity RPC/function: none.
- Embedding provider/model: none encoded.
- Metric assumption--cosine, inner product, or Euclidean: none.
- Storage Vector Buckets: only commented example configuration; not active.

A fixed embedding model and dimension must be chosen before introducing an
effective HNSW/IVFFlat index or dimension-specific retrieval contract.

## 11. Existing Backend Logic Relevant to Mengzhen

- [`utils/supabase/server.ts`](../utils/supabase/server.ts): cookie-aware server
  Supabase client using the publishable key. Reuse for authenticated,
  RLS-enforced Server Actions and Route Handlers.
- [`utils/supabase/client.ts`](../utils/supabase/client.ts): browser client. Do
  not use for Claude credentials, embedding secrets, privileged ingestion, or
  sensitive orchestration.
- [`utils/supabase/dal.ts`](../utils/supabase/dal.ts): authoritative `getUser()`
  and `requireUser()` helpers. Reuse provider authentication, but add
  RAG-specific visit authorization close to each operation.
- [`utils/supabase/proxy.ts`](../utils/supabase/proxy.ts): session refresh and
  optimistic route gating. It is not sufficient authorization for a chat
  endpoint.
- [`app/auth/actions.ts`](../app/auth/actions.ts): existing email/password
  authentication; unrelated to retrieval.
- `app/internal/login/actions.ts` and organization-creation actions: internal
  administration only; do not reuse as RAG authorization.
- API route handlers: none.
- RAG/embedding/chunking/document-ingestion modules: none.
- Claude/Anthropic modules or dependencies: none.
- Document parsers: none.

## 12. What Mengzhen Should Not Touch

Unless a demonstrated RAG dependency requires an approved change, avoid:

- Internal admin authentication and `internal_admins`.
- `/internal/login`.
- Protected internal layout/routing.
- Create Organization and its idempotency ledger.
- Organization invitations and invite tokens.
- Organization onboarding UI.
- Summary SMS/email delivery behavior.
- Marketing/auth/design-system pages.
- Earlier migrations.
- Provider frontend styling.

RAG work should preserve existing organization membership RLS and use exact
visit scoping in addition to tenant scoping.

## 13. Recommended Starting Point

The smallest safe milestone is a local synthetic vertical slice:

```text
synthetic organization + authorized staff membership
-> synthetic patient and visit
-> synthetic visit_source and summary
-> synthetic approved organization_source
-> deterministic chunking
-> one explicitly selected embedding model/dimension
-> store document and organization vectors
-> ask one test question
-> retrieve only:
     exact organization
     exact visit
     relevant organization knowledge
     visit summary
-> send minimized context to Claude
-> store assistant message
-> store validated source IDs
-> return answer with source attribution
```

Before implementing that slice, two schema decisions need explicit approval:

1. How organization knowledge becomes "approved."
2. How summaries and structured facts are represented in source attribution,
   since `message_sources` currently cites only chunk IDs.

The first tests should include negative cases proving that retrieval cannot
return another organization's data, another visit in the same organization, or
a chunk inconsistent with the conversation's visit.

## Review Scope and Verification

- All nine existing Supabase migrations were inspected in timestamp order.
- Relevant RLS and pgTAP assertions were inspected.
- Current Supabase server, browser, proxy, DAL, and auth utilities were
  inspected.
- Relevant documentation and security guidance were inspected.
- No application or database implementation was changed.
- No migration was created or modified.
- No remote Supabase resource was accessed.
- No Git command was run.

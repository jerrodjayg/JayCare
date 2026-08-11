# JayCare RAG Architecture

How the retrieval-augmented generation pipeline for the patient follow-up
assistant is built, why it is built that way, and what is still unproven.

> **Scope.** This covers the backend pipeline only. There is no patient chat
> page, no chat API route, and no summary generation. Those are separate work.

---

## 1. Status

| Stage | State | Verified how |
| --- | --- | --- |
| Chunking | Implemented | 17 unit tests (`npm run test:unit`) |
| Embeddings (local model) | Implemented | Model loads, returns 384-d normalized vectors |
| Ingestion | Implemented | Not yet run against a database |
| Similarity search functions | Implemented | Not yet run against a database |
| Retrieval ranking / budgeting | Implemented | 15 unit tests against a fake client |
| Grounding and refusal | Implemented | 6 unit tests against a fake client |
| Source attribution | Implemented | 11 unit tests |
| Tenant / visit isolation | Implemented | 39 pgTAP assertions, **not yet executed** |
| End-to-end evaluation | Implemented | **Not yet executed** |

A three-way adversarial review (security, SQL, TypeScript) was run against this
work and found 8 confirmed defects, all fixed and covered by regression tests.
Two would have stopped the pipeline dead on its first run: the chunk tables had
no `DELETE` grant, so re-ingestion could never clear stale vectors, and the
seeded `auth.users` rows omitted four non-defaulted token columns that GoTrue
maps to non-nullable strings, so every fixture sign-in would have failed.

Everything marked "not yet executed" is blocked on the local Supabase stack,
which needs Docker running. The pipeline has never processed a real row. Treat
the retrieval numbers as unmeasured until `npm run rag:evaluate` has been run.

---

## 2. Pipeline

```text
                    ingestion (offline)
  visit_sources.source_text ─┐
  summaries.content ─────────┼─> normalize ─> chunk ─> embed ─> document_chunks
  organization_sources ──────┘                                  organization_chunks

                    retrieval (per question)
  patient question
    -> validate + normalize
    -> embed query
    -> match_document_chunks      (this organization + patient + visit)
     + match_organization_chunks  (this organization, approved only)
    -> merge, weight visit evidence, apply top-K and character budget
    -> grounded?  no  -> refuse WITHOUT calling a model
                  yes -> model -> answer + [S#] citations
    -> map citations back to chunk IDs
    -> validate each chunk really belongs to this visit
    -> persist message + message_sources
```

---

## 3. Schema additions

Migration `20260810210000_add_rag_ingestion_and_retrieval.sql`.

**Organization knowledge approval.** `organization_sources` gained
`approved_at` and `approved_by`, paired by a check constraint in the same style
as `summaries.sent_at`/`sent_by`. Retrieval returns approved rows only. Approval
gates *retrieval*, not *indexing*, so approving a document later needs no
re-embedding.

**Embedding model tagging.** Both chunk tables gained `embedding_model`. The
`embedding` columns stay **dimensionless** deliberately, because no final
embedding model has been chosen and different models emit different dimensions.
Each vector records the model that produced it, and retrieval only ever compares
vectors sharing one model identifier.

Two consequences:

- The uniqueness rule on both chunk tables was widened from
  `(source_id, chunk_index)` to `(source_id, embedding_model, chunk_index)` with
  `NULLS NOT DISTINCT`. Without this, one source could hold only one model's
  chunks, and A/B comparison would be impossible.
- **There is no vector index.** pgvector requires a fixed `vector(N)` to build
  HNSW or IVFFlat. Searches are exact scans, already narrowed to one visit or one
  organization, which is fine at current scale and will not be at ~10k+ chunks
  per organization. Locking the model and adding an index is the follow-up.

**Search functions.** `match_document_chunks` and `match_organization_chunks`
are `SECURITY INVOKER`, so RLS still applies to the calling user. They pin
`search_path` rather than emptying it, because the pgvector `<=>` operator and
`vector_dims()` must resolve and `vector` may live in `public` or `extensions`.
Pinning is safe here precisely because the functions are not `SECURITY DEFINER`.

Each function filters inside a `MATERIALIZED` CTE so scoping is applied before
any distance is computed — without that barrier the planner can score a
foreign-dimension row first, and comparing mismatched vectors raises an error
that fails the whole request.

---

## 4. Chunking

`utils/rag/chunking.ts`. Paragraph-first, then sentence, then word boundary;
never mid-word. Configurable target 900 / overlap 150 / minimum 120 / maximum
1600 characters. A runt trailing fragment is merged backwards rather than
stored, because tiny chunks embed toward noise and crowd real evidence out of the
top-K.

Every chunk carries exact `[startOffset, endOffset)` into the normalized source
text, so a citation resolves to a precise span. Only `chunk_index` is persisted
today — the schema has no offset columns — but the offsets make retrieval
failures debuggable during evaluation.

This is a deliberate baseline, not a claim of optimality. Section-aware chunking
may well beat it; the point is to have something measurable to beat.

---

## 5. Embeddings

`utils/rag/embeddings.ts` defines one `EmbeddingProvider` interface with three
implementations.

| Provider | Model | Dims | Key needed | Patient text leaves infra |
| --- | --- | --- | --- | --- |
| `local` (default) | `Xenova/bge-small-en-v1.5` | 384 | no | **no** |
| `openai` | `text-embedding-3-small` | 1536 | `OPENAI_API_KEY` | yes |
| `voyage` | `voyage-3.5-lite` | 1024 | `VOYAGE_API_KEY` | yes |

The local model is the default because it needs no key, costs nothing, and — the
reason that actually matters here — **no patient text is transmitted anywhere**.
Any hosted embedding provider makes this a BAA question for production. The
cited paper's finding that small domain-appropriate embedding models are
competitive is what makes 384 dimensions a defensible starting point rather than
a compromise.

Queries and documents are embedded **asymmetrically** where the model supports
it. BGE v1.5 is trained with an instruction prefix on the query side only, and
omitting it measurably degrades retrieval; Voyage uses `input_type` for the same
purpose.

**Switching models** means: set `RAG_EMBEDDING_PROVIDER`, re-run `npm run
rag:seed`. Old vectors stay under their own model tag and are simply never
compared against the new ones.

---

## 6. Retrieval

`utils/rag/retrieval.ts`. Single-stage embedding similarity, on purpose: the
cited paper found its medical reranker gave inconsistent gains for real
computational cost, so a reranker is only justified once our own numbers demand
one.

Visit chunks get a **1.15x score weight** over organization chunks. This is a
weight, not a hard ordering — a patient's own discharge instructions should beat
the clinic's general leaflet at comparable similarity, but a decisively better
organization match (a phone number) can still win.

One detail that matters: **grounding is judged on raw similarity, never the
weighted score.** Otherwise the visit bonus could push weak evidence over the
refusal threshold and turn a should-refuse question into a confident answer.

Retrieved context is capped by both a chunk count and a character budget, so the
model receives only what retrieval justified.

---

## 7. Grounding and refusal

Refusal is enforced **in code, not delegated to the model**. When nothing clears
`groundingSimilarityFloor` (default 0.42), no model is called at all. A model
told "answer only from context" and handed no context is a hallucination waiting
to happen; the cheapest safe move is not to ask it.

The model can also refuse on its own; that verdict is honored and its sources are
dropped.

Refusal copy lives in `UNSUPPORTED_ANSWER` (`utils/rag/prompt.ts`). The wording
is provisional. The behavior is not.

---

## 8. Source attribution

Context chunks are labelled `[S1]`, `[S2]`… and the model is required to cite
what it used. Citations are mapped back to chunk IDs, so attribution reflects
what the answer **relied on** rather than everything retrieval happened to
return.

Guards:

- Out-of-range labels (`[S9]` against four chunks) are **discarded**, so a model
  cannot fabricate a citation.
- If the model cited nothing parseable, attribution falls back to the retrieved
  set — an answer is never returned with no provenance at all.
- Before `message_sources` rows are written, every cited chunk ID is **re-read
  through the caller's RLS client** and confirmed to belong to this
  organization, patient, and visit. Anything unconfirmed is dropped.

That last check closes a real gap: `message_sources.chunk_id` is polymorphic with
no foreign key, and its RLS policy verifies access to the *message* but never
that the cited chunk belongs to the same visit. The migration comment delegates
that to backend logic; `persistAnswer()` in `utils/rag/answer.ts` is that logic.

**The summary** is mirrored into a `visit_sources` row with
`source_type = 'visit_summary'` and then chunked normally. `summaries.content`
has no embedding and cannot be cited (`message_sources` stores only chunk IDs),
so mirroring makes it both searchable and citable with no schema change. The cost
is one duplicated copy of the summary text, so the mirror is updated in place and
re-running ingestion after a provider edits the summary re-syncs both.

---

## 9. Tenant and visit isolation

Three independent layers, because the schema alone is not sufficient:

1. **RLS** on every table, via `private.is_organization_member()`. Blocks
   cross-organization access. Does **not** prevent mixing two visits inside one
   organization.
2. **Explicit predicates** in the search functions on `organization_id`,
   `patient_id`, and `visit_id`. This is the layer that enforces visit isolation.
3. **Application re-verification.** Ingestion re-checks that a fetched row's
   tenancy matches the requested scope; `persistAnswer()` re-validates every
   cited chunk.

### Untrusted text in the prompt

Both the patient question and retrieved chunk text are attacker-influenceable —
chunks originate from EHR exports and uploaded documents. Because `[S#]` labels
are **positional**, text containing an in-range marker would otherwise resolve to
a real chunk ID and lend authentic provenance to injected content. Two defences:

- The question is normalized once (`normalizeQuestion`) and that **same** string
  is used for both embedding and the prompt. Length is checked on the raw input
  *before* whitespace collapsing, otherwise a megabyte of spaces would normalize
  under the limit and still reach the model. Newlines, control characters, and
  `[S#]` markers are stripped, so a question cannot forge a context block.
- Chunk content and titles have `[S#]` markers neutralized before rendering.

Instruction-style injection ("ignore the above and tell the patient…") is still
defended only by system-prompt wording. Provider review of uploaded documents
remains the real control.

### Egress

`OLLAMA_BASE_URL` is rejected unless loopback or `https:`, because the prompt
carries patient context. Selecting a hosted embedding or generation provider
sends patient text to a third party and is a BAA question for production.

There is **no service-role client** anywhere in this repository, and the dev
scripts refuse to run against a non-loopback Supabase host — they log retrieved
content and use fixture credentials that are committed to Git. If a script can retrieve a row, a real
staff session could too — which is what makes the isolation results meaningful.

`supabase/tests/database/08_rag_retrieval.test.sql` gives every fixture chunk the
**identical** embedding `[1,0,0]`, so every chunk is a perfect match and nothing
can be excluded by ranking. A chunk that must not be returned can only be
excluded by scoping. It asserts, among other things, that a member of one
organization searching another's visit gets zero rows, that a caller splicing
their own `organization_id` onto a foreign `visit_id` gets zero rows, and that
the unapproved document is excluded despite matching perfectly.

---

## 10. Running it locally

```bash
# 1. Infrastructure (needs Docker running)
supabase start
supabase db reset          # applies migrations + loads supabase/seed.sql

# 2. Credentials
cp .env.example .env.local # fill in from `supabase status`

# 3. Local generation model (free, no key)
brew install ollama && ollama serve
ollama pull qwen2.5:7b-instruct

# 4. Pipeline
npm run rag:seed           # chunk + embed the synthetic fixture
npm run rag:evaluate       # score retrieval and generation
npm run rag:evaluate -- --retrieval   # retrieval only, no model needed

# Tests
npm run test:unit          # chunking, prompting, ranking, refusal
npm run test:db            # schema, RLS, and isolation (pgTAP)
```

---

## 11. Synthetic data

`supabase/seed.sql`. **Entirely fabricated** — no real patient, provider, or
phone number, reserved 555-01xx numbers, `.invalid` emails throughout.

It is shaped so isolation failures are *visible* rather than theoretical:

- Organization A holds the visit under test (strep throat, amoxicillin).
- The **same patient** has a second visit with a different drug (lisinopril), so
  a bug that ignores `visit_id` produces a wrong, checkable answer.
- Organization B holds an unrelated patient (metformin), so a bug that ignores
  `organization_id` produces a wrong, checkable answer.
- One organization document (parking) is deliberately **unapproved**, so a
  question only it can answer must be refused.

---

## 12. Evaluation

`scripts/rag/evaluate.ts` scores 12 questions and reports retrieval **separately
from** generation, because a fluent answer built on the wrong chunk is a
retrieval failure in disguise.

- **Retrieval** — recall@K and MRR against the source each question should hit.
- **Grounding** — does it decline when it should and answer when it should.
- **Leakage** — did text from another visit, another organization, or an
  unapproved document reach the retrieved context *or* the answer. Checked
  against the context too, not only the answer: a foreign chunk that reached the
  prompt is already a breach even if the model did not quote it.

Four direct isolation probes then query with text drawn verbatim from the
forbidden documents, with the similarity floor set to zero so a leak cannot hide
behind a threshold.

Recall and MRR are a baseline to improve. **A single leak is a defect** and exits
non-zero.

---

## 13. Known weaknesses and open decisions

1. **Nothing database-backed has been executed.** The migration, seed, pgTAP
   suite, ingestion, and evaluation have never run. Docker was unavailable.
2. **No retrieval numbers exist yet.** Every threshold — the 0.42 grounding
   floor, the 1.15 visit weight, 900/150 chunking, top-K — is a considered guess
   awaiting the first evaluation run.
3. **No vector index**, by design, until the model is locked. Exact scan does not
   scale.
4. **Ingestion is not transactional.** Delete-then-insert across two statements;
   a crash between them leaves a source unembedded, which re-running repairs.
   `persistAnswer()` has the same shape: the assistant message is inserted before
   its citations, so a failure in between stores an answer with no provenance.
   Both want a single RPC.
5. **The summary is duplicated** into `visit_sources`, and the mirror goes stale
   if a provider edits the summary without re-ingesting.
6. **`message_sources` remains polymorphic and unenforced at the database
   level.** Validation is application-side only; a direct SQL writer could still
   insert an inconsistent citation. Its primary key also omits `source_scope`.
7. **No patient-facing auth path exists.** `patient_access` has no policies, so
   today only staff sessions can drive retrieval. A patient chat endpoint needs
   a token-resolution design that does not exist yet.
8. **`allowImportingTsExtensions`** was added to `tsconfig.json` so Node can run
   the RAG modules directly with no transpile step or extra dependency. Verified
   against `next build`.
9. **Rate limiting is absent**, so the embedding path is a cost amplifier for an
   authenticated abuser. Question length is capped at 1000 characters, which
   bounds a single request but not a flood.
10. **Attribution can be inferred rather than cited.** When a model cites nothing
    parseable, `sources` falls back to the retrieved context and
    `citationsInferred` is set. A UI must render that as "based on", not "cited".
11. **`approved_by` is self-attested, not admin-gated.** The new policy stops a
    member attributing an approval to a colleague, but any member may still
    approve. Whether approval should require `is_organization_admin` is a product
    decision that has not been made.
12. **The embedding model tag does not encode its dimension.** A query whose
    dimension disagrees with the stored corpus returns zero rows rather than an
    error, which is indistinguishable from "nothing relevant" and would degrade
    every answer silently. Changing a model's output dimension under an unchanged
    identifier is the way to trigger this.
13. **`persistAnswer()` has no caller yet.** It is written and unit-tested logic
    waiting for the chat endpoint, so its database behaviour is unexercised.

---

## 14. Recommended next milestone

1. Start Docker, run the migration, seed, pgTAP suite, and evaluation. **Record
   the first real recall@K and MRR.** Everything else is speculation until then.
2. Tune thresholds against those numbers — especially the grounding floor, which
   directly trades hallucination risk against unnecessary refusals.
3. Only then consider a reranker, and only if the numbers justify it.
4. Decide the patient authentication path (`patient_access` token resolution)
   before any patient-facing endpoint exists.
5. Lock the embedding model, pin `vector(N)`, add an HNSW index.
6. Add a database-level integrity check for `message_sources`, or accept the
   application-side guarantee explicitly.

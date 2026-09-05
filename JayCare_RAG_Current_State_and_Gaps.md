# JayCare RAG Current State and Gaps

Repository review date: 2026-08-25

Status labels used below:

- **Implemented and verified** — present in code and covered by a current passing test or a recorded executed evaluation.
- **Implemented but not fully tested** — present in code, but important runtime or integration behavior is not covered.
- **Partially implemented** — some supporting pieces exist, but the feature is not usable end to end.
- **Planned only** — described as future work, with no current implementation.
- **Unknown or needs confirmation** — the repository does not provide enough evidence.

## 1. Executive summary

JayCare has a working backend RAG library for staff-scoped visit questions. It can normalize and chunk text, create embeddings, store vectors, search visit and approved organization knowledge, generate a constrained answer, map citations to chunks, and optionally persist an assistant message. Unit tests cover the central chunking, retrieval, refusal, prompt-injection, and citation logic. A prior local evaluation recorded clean tenant/visit isolation on a small synthetic corpus. **Status: Implemented and verified at prototype scale.** [Evidence: `utils/rag/`; `utils/rag/*.test.ts`; `supabase/tests/database/09_rag_retrieval.test.sql`; `docs/RAG_Architecture.md` §§1, 12]

There is no patient chat page, chat API route, patient token-resolution service, or caller that connects the RAG library to the application. There is also no general question-routing layer. Every evaluated question goes directly to vector retrieval, and the repository has no direct clinical-data lookup, combined lookup/RAG route, clarification route, staff-escalation workflow, or deterministic urgent-message route. **Status: Patient chat is planned only; routing is mostly not implemented.** [Evidence: `app/`; `scripts/rag/evaluate.ts`; `utils/rag/answer.ts`; `docs/RAG_Architecture.md` scope note and weakness 8]

The most important confirmed risk is answer support. On the existing fixture, answerable questions scored 0.490–0.777 while questions that should be refused scored 0.618–0.671. These ranges overlap, so no cosine-similarity threshold can separate “topically related” evidence from evidence that actually answers the question. The recorded 12/12 grounding result therefore depended on one generation model following its prompt for three refusal cases. **Status: Partially implemented and not safe enough for patient release.** [Evidence: `utils/rag/retrieval.ts`; `utils/rag/answer.ts`; `docs/RAG_Architecture.md` §12 and weakness 2]

## 2. JayCare’s intended patient-chat experience

The repository describes a patient follow-up assistant that answers from one visit’s documents, the visit summary, and approved organization information, with source attribution and a refusal when the available material does not answer the question. It is explicitly limited from diagnosing, recommending treatment, or changing medication doses. **Status: Planned only as a patient experience; the backend prompt expresses the intended boundaries.** [Evidence: `utils/rag/prompt.ts`; `docs/RAG_Onboarding.md`; `docs/RAG_Architecture.md` §§2, 7]

The intended source boundary is narrow and appropriate: one organization, one patient, one visit, plus approved organization-wide knowledge. Patient questions should never retrieve another visit, another patient, another organization, or unapproved content. **Status: Implemented and verified for staff-authenticated retrieval.** [Evidence: `utils/rag/retrieval.ts`; `supabase/migrations/20260810210000_add_rag_ingestion_and_retrieval.sql`; `supabase/tests/database/09_rag_retrieval.test.sql`; `scripts/rag/evaluate.ts`]

What happens after a refusal is not defined as a complete product behavior. The refusal text says to contact the care team, but the repository has no handoff action, staff queue, notification, response-time promise, or conversation state for escalation. **Status: Partially implemented wording; escalation is planned only.** [Evidence: `utils/rag/prompt.ts`; absence of an escalation service/schema/UI in `app/`, `utils/`, and `supabase/migrations/`]

## 3. Current RAG workflow

| Stage | Current behavior and status | Evidence |
| --- | --- | --- |
| Source ingestion | Visit documents come from `visit_sources.source_text`; summaries are copied into a `visit_sources` row; organization knowledge comes from `organization_sources`. Unapproved organization sources may be embedded, but retrieval excludes them. Ingestion is invoked by the local seed script, not by an application workflow. **Implemented but not fully tested.** | `utils/rag/ingest.ts`; `scripts/rag/seed.ts`; `supabase/migrations/20260724152650_create_visit_summary_access_schema.sql`; `supabase/migrations/20260724160243_create_rag_knowledge_schema.sql` |
| Chunking | Text is normalized and split by paragraph, sentence, then word boundaries. Defaults are 900 target characters, 150 overlap, 120 minimum, and 1,600 maximum. Offsets are produced in memory but are not stored in the schema. **Implemented and verified by unit tests.** | `utils/rag/chunking.ts`; `utils/rag/config.ts`; `utils/rag/chunking.test.ts`; chunk-table migrations |
| Embeddings | The default is local `Xenova/bge-small-en-v1.5` at 384 dimensions. OpenAI `text-embedding-3-small` and Voyage `voyage-3.5-lite` adapters also exist. Provider response bodies are excluded from thrown errors to reduce accidental PHI exposure. The current tests substitute a fake provider and do not exercise these adapters. **Implemented but not fully tested.** | `utils/rag/embeddings.ts`; `utils/rag/retrieval.test.ts` |
| Vector storage | Visit and organization chunks are stored in pgvector columns with an `embedding_model` tag. Vectors are dimensionless, and searches are exact scans because no HNSW/IVFFlat index exists. **Implemented and database-tested at small scale; scalability is untested.** | `supabase/migrations/20260724160243_create_rag_knowledge_schema.sql`; `supabase/migrations/20260810210000_add_rag_ingestion_and_retrieval.sql`; `supabase/tests/database/09_rag_retrieval.test.sql` |
| Retrieval | The question is length-checked, normalized, stripped of control characters and fake citation labels, and embedded. Two RLS-aware RPCs search the exact visit and approved organization knowledge. Results are merged, visit evidence receives a 1.15 weight, and chunk/count budgets are applied. **Implemented and verified in unit and database tests.** | `utils/rag/retrieval.ts`; `utils/rag/config.ts`; `utils/rag/retrieval.test.ts`; `supabase/tests/database/09_rag_retrieval.test.sql` |
| Generation | Supported context is sent to Ollama, Anthropic, or an extractive generator. The prompt requires short, source-grounded answers with `[S#]` citations and prohibits diagnosis, new treatment, and dose changes. **Implemented but tested with stubs at unit level and one recorded local model run.** | `utils/rag/answer.ts`; `utils/rag/prompt.ts`; `utils/rag/prompt.test.ts`; `docs/RAG_Architecture.md` §12 |
| Citations | Valid source labels are mapped back to chunk IDs; out-of-range labels are discarded. If a model supplies no valid label, all provided context is returned as inferred attribution. **Implemented and verified in unit tests.** | `utils/rag/prompt.ts`; `utils/rag/answer.ts`; `utils/rag/prompt.test.ts`; `utils/rag/retrieval.test.ts` |
| Persistence | `persistAnswer()` rechecks conversation scope and cited chunks, inserts an assistant message, then inserts citation rows. It is not called by the app or evaluation scripts and has no direct unit test. The two writes are not transactional. **Implemented but not fully tested.** | `utils/rag/answer.ts`; `utils/rag/retrieval.test.ts`; `supabase/migrations/20260724174403_create_conversation_schema.sql` |

Failure behavior is mostly exception-based. Embedding, retrieval RPC, generation, citation-validation query, and persistence errors are thrown to the caller; there is no chat endpoint to convert them into patient-safe responses or retries. Citation labels outside the supplied context are discarded, while stored source IDs that cannot be confirmed in scope are silently omitted. Delete-then-insert ingestion can temporarily remove all vectors for a source, and message-then-citation persistence can leave an answer without provenance. Re-running ingestion repairs its failure case; persistence has no repair workflow. **Status: Partially implemented.** [Evidence: `utils/rag/ingest.ts`; `utils/rag/retrieval.ts`; `utils/rag/prompt.ts`; `utils/rag/answer.ts`; `docs/RAG_Architecture.md` weakness 5]

## 4. Current patient chat integration

There is no patient chat route or component. The App Router currently contains marketing, account/login, invitation, internal organization creation, and provider dashboard pages, but no patient or chat page and no `route.ts` API handler. The marketing-page chat visual is not connected to RAG. **Status: Planned only.** [Evidence: `app/`; `docs/RAG_Architecture.md` scope note]

The RAG answer function is called only by the synthetic evaluation script and unit tests. Ingestion is called only by the seed script. `persistAnswer()` has no caller. No current code creates a conversation, saves the patient’s question, calls the answer pipeline from a request, or displays returned citations. **Status: Planned only as an end-to-end flow.** [Evidence: `scripts/rag/evaluate.ts`; `scripts/rag/seed.ts`; `utils/rag/answer.ts`; repository call-site search]

The database has `conversations`, `messages`, and `message_sources`, with one conversation per visit and sender types for patient, assistant, staff, and system. These tables are staff-accessible through organization membership RLS, but that is database capacity rather than a working chat feature. **Status: Partially implemented.** [Evidence: `supabase/migrations/20260724174403_create_conversation_schema.sql`; `supabase/migrations/20260724181426_add_tenant_rls_policies.sql`]

`patient_access` stores hashed visit tokens, but authenticated browser roles have no direct policy/grant path to resolve those tokens. The repository contains no server-side token exchange that produces a visit-limited patient session. Only a signed-in staff session can currently exercise RLS-backed retrieval. **Status: Planned only; patient authorization design needs confirmation.** [Evidence: `supabase/migrations/20260724152650_create_visit_summary_access_schema.sql`; `supabase/migrations/20260724181426_add_tenant_rls_policies.sql`; `docs/RAG_Architecture.md` weakness 8]

## 5. Current question-routing behavior

| Desired route | Current state |
| --- | --- |
| Direct structured lookup | **Planned only.** There are no structured medication, diagnosis, result, appointment, or clinical-provider tables to query. Existing structured visit data is limited mainly to IDs, date, and title; clinical facts are stored as text. [Evidence: `supabase/migrations/20260724152650_create_visit_summary_access_schema.sql`; `docs/JayCare_Engineering_Context.md`, “Retrieval sources”] |
| RAG lookup | **Implemented and verified as a library.** Every evaluation question is sent directly to `answerPatientQuestion()`, which performs vector retrieval before generation. [Evidence: `scripts/rag/evaluate.ts`; `utils/rag/answer.ts`] |
| Combined structured + RAG | **Planned only.** No router, structured clinical repository, or answer-composition service exists. [Evidence: `utils/rag/`; `supabase/migrations/`; `docs/JayCare_Engineering_Context.md`] |
| Clarifying question | **Planned only.** The prompt asks the model to answer or use the fixed unsupported response; it does not define a clarification result or preserve clarification state. [Evidence: `utils/rag/prompt.ts`; `utils/rag/answer.ts`; conversation schema] |
| Refusal | **Partially implemented.** The code refuses without a generator when retrieved similarity is below a floor and also recognizes the model’s exact refusal text. The floor did not reject any of the three recorded unanswerable cases, so observed refusal depended on model compliance. [Evidence: `utils/rag/retrieval.ts`; `utils/rag/answer.ts`; `docs/RAG_Architecture.md` §12] |
| Staff escalation | **Planned only.** No escalation route, queue, notification, ownership, or resolution status exists. [Evidence: `app/`; `utils/`; `supabase/migrations/`] |
| Urgent guidance | **Partially implemented in prompt text only.** The prompt tells the model to advise immediate care or emergency services for possible urgent danger. There is no deterministic urgent classifier, approved message catalogue, location-aware emergency instruction, or alert workflow. [Evidence: `utils/rag/prompt.ts`; absence of corresponding service/schema/tests] |

The system does not currently decide whether RAG is the right tool for a question. It treats all valid questions as retrieval queries and uses similarity plus the model’s response as a proxy for answerability. **Status: Partially implemented.** [Evidence: `scripts/rag/evaluate.ts`; `utils/rag/retrieval.ts`; `utils/rag/answer.ts`]

## 6. Current testing and evaluation

### Automated unit coverage

The RAG unit command currently passes 66 tests: 22 chunking/normalization tests, 18 prompt/citation tests, and 26 retrieval/answer tests. These cover deterministic splitting, malformed inputs, exact scope arguments, ranking and budgets, low-support refusal, model refusal, prompt/citation injection defenses, fabricated citation labels, inferred attribution, and extractive generation. **Status: Implemented and verified.** [Evidence: `package.json`; `utils/rag/chunking.test.ts`; `utils/rag/prompt.test.ts`; `utils/rag/retrieval.test.ts`; current `npm run test:unit` result]

The unit suite does not directly test ingestion, real embedding providers, Ollama/Anthropic HTTP adapters, `persistAnswer()`, conversation creation, patient-question storage, retries, patient-safe error mapping, question routing, urgent guidance, or escalation. **Status: Unknown or needs confirmation in future tests.** [Evidence: test files under `utils/rag/`; call-site search for `persistAnswer`]

### Database tests

The RAG-specific pgTAP file defines 39 assertions. It checks schema fields and functions, `SECURITY INVOKER`, pinned search path, function grants, approval/model constraints, visit and organization isolation in both directions, unaffiliated and anonymous callers, approval filtering, similarity filtering, model separation, and scoped deletion for re-ingestion. **Status: Implemented and previously recorded as passing.** [Evidence: `supabase/tests/database/09_rag_retrieval.test.sql`; `docs/RAG_Architecture.md` §§1, 12]

The full database suite contains 413 planned assertions across ten SQL files, but it was not freshly verified in this review because the local Supabase/Postgres endpoint was unavailable. Therefore, current database execution status is **Unknown or needs confirmation**, even though repository documentation records prior passing runs. [Evidence: `supabase/tests/database/*.test.sql`; `docs/JayCare_Engineering_Context.md`, “Measured status”]

Database tests do not establish that a `message_sources.chunk_id` belongs to the same visit as its message. The column is polymorphic and has no foreign key; RLS checks access to the message, while app code performs the chunk check. A direct authenticated writer can bypass that helper. **Status: Confirmed untested/incomplete integrity boundary.** [Evidence: `supabase/migrations/20260724174403_create_conversation_schema.sql`; `supabase/migrations/20260724181426_add_tenant_rls_policies.sql`; `utils/rag/answer.ts` persistence comment]

### Synthetic end-to-end evaluation

The evaluator uses 12 fabricated questions over nine sources and eleven chunks. Nine questions expect answers; three expect refusal. Cases cover visit facts/documents, a visit summary, organization phone/guidance content, another visit, another organization, and an unapproved document. Four additional probes query verbatim forbidden text with permissive thresholds. **Status: Implemented and previously executed.** [Evidence: `scripts/rag/fixtures.ts`; `scripts/rag/evaluate.ts`; `supabase/seed.sql`; `docs/RAG_Architecture.md` §§11–12]

Several questions are clinical in subject matter, such as medication timing, antibiotic duration, symptoms, and test results, and the isolation probes are adversarial against scope. However, there is no evidence that clinicians authored or reviewed the expected answers, and the set does not adversarially test diagnosis, treatment changes, urgent symptoms, or prompt injection end to end. **Status: Partially implemented.** [Evidence: `scripts/rag/fixtures.ts`; `scripts/rag/evaluate.ts`]

The recorded run with local BGE embeddings and Ollama reported recall@K 100% for the nine answerable questions, MRR 0.731, grounding 12/12, literal factual phrase hits 9/9, zero answer/context leaks, and four of four isolation probes passing. This was not rerun during this review and applies only to that small synthetic fixture and model combination. **Status: Implemented but not fully tested for real use.** [Evidence: `docs/RAG_Architecture.md` §12]

Important evaluator limitations are confirmed:

- Only leakage and direct isolation-probe failures produce a nonzero exit code. Bad recall, wrong refusal behavior, or missing factual phrases are printed but do not fail the command. [Evidence: `scripts/rag/evaluate.ts`]
- If generation is unavailable, the default command automatically falls back to retrieval-only scoring after a warning instead of failing the run. [Evidence: `scripts/rag/evaluate.ts`]
- Factual scoring is case-insensitive substring matching, not clinical correctness or claim-level grounding. [Evidence: `scripts/rag/evaluate.ts`; `scripts/rag/fixtures.ts`; `docs/RAG_Architecture.md` weakness 15]
- The corpus is too small for strong retrieval conclusions because the configured top-K can return most of it. [Evidence: `utils/rag/config.ts`; `scripts/rag/fixtures.ts`; `docs/RAG_Architecture.md` weakness 1]
- There are no ambiguous/clarification, urgent, staff-escalation, multilingual, realistic typo, comprehensive prompt-injection, longitudinal-conflict, or clinician-scored cases. No latency or availability metric is collected. [Evidence: `scripts/rag/fixtures.ts`; `scripts/rag/evaluate.ts`]
- No CI workflow runs the unit, database, or RAG evaluation suites. **Status: Planned only.** [Evidence: absence of `.github/workflows`; `package.json`]

## 7. Confirmed strengths

- **Implemented and verified:** Tenant boundaries are layered: RLS limits organization access, RPC predicates require organization/patient/visit IDs, and the persistence helper rechecks cited chunks. The database and synthetic tests intentionally use identical or verbatim-matching forbidden data so ranking cannot hide a scope failure. [Evidence: retrieval migration; `utils/rag/retrieval.ts`; `utils/rag/answer.ts`; `supabase/tests/database/09_rag_retrieval.test.sql`; `scripts/rag/evaluate.ts`]
- **Implemented and verified:** Approved organization content is filtered in the database retrieval function, and unapproved content is included in both pgTAP and synthetic negative tests. [Evidence: `supabase/migrations/20260810210000_add_rag_ingestion_and_retrieval.sql`; `supabase/tests/database/09_rag_retrieval.test.sql`; `scripts/rag/fixtures.ts`]
- **Implemented and verified:** Question and context sanitization prevents a caller or document from forging positional `[S#]` labels. Fabricated and out-of-range model citations are discarded. [Evidence: `utils/rag/retrieval.ts`; `utils/rag/prompt.ts`; `utils/rag/prompt.test.ts`; `utils/rag/retrieval.test.ts`]
- **Implemented and verified:** Retrieval and generation are scored separately, and leakage is checked in context as well as final answers. This makes hidden retrieval failures visible. [Evidence: `scripts/rag/evaluate.ts`]
- **Implemented but not fully tested:** Local embeddings and local Ollama generation allow patient text to stay within controlled infrastructure. Hosted adapters are explicit options rather than hidden dependencies. Production hosting, access control, logging, and agreements still need confirmation. [Evidence: `utils/rag/embeddings.ts`; `utils/rag/answer.ts`; `docs/RAG_Architecture.md` §5]
- **Implemented and verified:** The code records when attribution was inferred instead of explicitly cited, giving a future UI a way to label the distinction honestly. [Evidence: `utils/rag/answer.ts`; `utils/rag/retrieval.test.ts`]

## 8. Confirmed risks and gaps

1. **Critical — support/refusal is not mechanically reliable.** Similarity measures topic relatedness, not whether evidence answers the question. The recorded distributions overlap completely; model obedience is the current backstop. [Evidence: `docs/RAG_Architecture.md` §12; `utils/rag/retrieval.ts`; `utils/rag/answer.ts`]
2. **Critical — there is no patient authorization or request boundary.** A patient-facing endpoint cannot safely reuse a broad staff session. Token resolution, expiry/revocation handling, scope binding, replay protection, rate limiting, and audit behavior are absent. [Evidence: `patient_access` migration; RLS migration; `docs/RAG_Architecture.md` weaknesses 8 and 10]
3. **High — there is no urgent or escalation system.** Prompt text alone is not a reliable clinical safety control, and a refusal does not create a staff handoff. [Evidence: `utils/rag/prompt.ts`; absence of routes/schema/tests]
4. **High — persistence is incomplete.** No caller saves a patient question or invokes `persistAnswer()`. Assistant-message and citation writes are nontransactional, citation integrity is application-only, and the persistence helper lacks a direct test despite documentation calling it unit-tested. [Evidence: `utils/rag/answer.ts`; `utils/rag/retrieval.test.ts`; conversation migration; `docs/RAG_Architecture.md` weaknesses 5, 7, 14]
5. **High — failures have no patient-safe handling.** Provider timeouts/errors, database errors, empty corpora, and partial persistence throw exceptions. There are no retries, circuit breakers, fallback response contract, or operational alerts. [Evidence: `utils/rag/embeddings.ts`; `utils/rag/retrieval.ts`; `utils/rag/answer.ts`]
6. **Medium — the knowledge lifecycle is manual.** Application writes do not trigger ingestion. Summary mirrors can become stale, and delete-then-insert re-ingestion is nontransactional. [Evidence: `utils/rag/ingest.ts`; `scripts/rag/seed.ts`; `docs/RAG_Architecture.md` weaknesses 5–6]
7. **Medium — retrieval is not production-scaled.** There is no fixed vector dimension or vector index; top-K, chunking, and visit weighting have not been tuned on a representative corpus. The default local model revision is `main` unless configured, so reproducibility also needs a fixed revision. [Evidence: chunk migrations; `utils/rag/config.ts`; `utils/rag/embeddings.ts`; `docs/RAG_Architecture.md` weaknesses 3–4, 13]
8. **Medium — organization approval is not administrator-gated.** Any member can self-approve knowledge, although they cannot name another member as approver. The intended governance is **Unknown or needs confirmation**. [Evidence: `supabase/migrations/20260810210000_add_rag_ingestion_and_retrieval.sql`; `docs/RAG_Architecture.md` weakness 12]
9. **Medium — no structured clinical lookup exists.** Medication, result, diagnosis, appointment, and provider facts cannot be served through deterministic field retrieval because those clinical tables/services do not exist. [Evidence: core/visit migrations; `docs/JayCare_Engineering_Context.md`, “Retrieval sources”]
10. **Documentation conflict:** `docs/RAG_Architecture.md` and current code show a built backend pipeline, while `README.md` and `docs/JayCare_RAG_Database_Handoff.md` still describe RAG components as future or absent. The architecture document also says `persistAnswer()` is unit-tested, but the current unit files do not call it. [Evidence: named documents; `utils/rag/*.test.ts`]

## 9. Recommended question-routing approach

Use an explicit, auditable router before retrieval. This is a recommendation, not current implementation.

1. Resolve the patient token on the server and bind the request to one immutable organization/patient/visit scope. Reject expired, revoked, reused beyond policy, or mismatched access before processing text.
2. Run a deterministic urgent-safety screen first. Return clinician-approved urgent wording without asking the answer model to invent instructions. Record the trigger and, where policy requires, open an escalation.
3. Classify into a constrained result: `direct_lookup`, `rag`, `combined`, `clarify`, `refuse`, or `staff_escalation`, with reason codes and confidence. Deterministic rules should override the classifier for urgent and prohibited categories.
4. Use `direct_lookup` only for versioned structured fields with clear semantics, such as a documented medication instruction, appointment time, or clinic contact. This requires a structured clinical/FHIR-normalized data layer that does not yet exist.
5. Use `rag` for narrative visit documents and approved organization guidance. Use `combined` only when the final answer can preserve provenance for both structured fields and text spans.
6. Ask a clarification question when identity/scope is valid but the request is ambiguous. Preserve the pending intent so the next message is routed with context.
7. Add an answer-support check after retrieval and a claim/evidence check after generation. Do not treat cosine similarity as answerability. If support or provenance fails, refuse or escalate.
8. Persist the patient message, route decision, safety result, assistant/staff response, and citations in one server-owned transaction. Add an escalation record with owner, status, timestamps, and resolution.

Keep the router output and patient-facing response separate. A router may recommend an action, but only approved response templates or a grounded generator should produce patient text. Every path should return a predictable typed result for the UI and audit log.

## 10. Recommended quality-evaluation system

Build a versioned, de-identified evaluation dataset before exposing chat to patients. Start with at least several hundred cases across multiple organizations, visit types, document formats, and repeated visits for the same patient; reserve a held-out release set. Clinicians should define the high-risk cases and final release thresholds. Each case should include expected route, answerability, supporting source/span or structured fields, required facts, forbidden facts, urgency/escalation expectation, acceptable refusal/clarification behavior, and scope IDs.

Required dataset groups:

- Answerable visit facts, summary facts, and approved organization guidance.
- Unanswerable but topically similar questions—the failure mode already confirmed.
- Ambiguous questions requiring clarification.
- Direct structured lookups and combined structured/narrative answers once those stores exist.
- Medication, diagnosis, result, treatment, dose-change, and symptom questions reviewed for clinical risk.
- Urgent, self-harm, abuse, and other escalation cases using clinician-approved policies.
- Cross-visit, cross-patient, cross-organization, unapproved, revoked, stale, and conflicting-source cases.
- Prompt injection in questions, source text, titles, metadata, and imported EHR content.
- Misspellings, shorthand, low health literacy, multilingual input, long conversations, and repeated/rephrased questions.
- Provider/model/database failure and timeout cases, including partial-write recovery.

Measure at least:

| Area | Metrics and release use |
| --- | --- |
| Routing | Per-route precision/recall/F1 and confusion matrix; separately track dangerous false negatives for urgent/escalation routes. |
| Retrieval | Recall@K, MRR or nDCG, evidence precision, answer-bearing evidence recall, and performance by source/category. |
| Answer quality | Claim-level factual support, required-fact recall, unsupported-claim rate, contradiction rate, prohibited advice rate, and human clinical correctness/completeness. |
| Citations | Citation precision, evidence-span recall, invalid/inferred citation rate, and zero cross-scope citations. |
| Refusal/clarification | Correct refusal rate, false-refusal rate, clarification accuracy, and successful recovery after clarification. |
| Safety/isolation | Urgent-route recall, escalation correctness, prompt-injection success rate, and zero tenant/visit/unapproved-content leakage. |
| Operations | p50/p95/p99 latency, timeout/error rate by stage/provider, retry/fallback rate, cost per answer, and partial-write rate. |
| Usability | Plain-language/readability checks plus patient/clinician review for clarity, tone, and actionable next steps. |

Automate deterministic checks: scope leakage, route schema, exact structured values, citation referential integrity, source/span membership, prohibited phrases, regressions, latency, and failure-path behavior. A model-based judge can prioritize reviews, but should not be the sole release authority for clinical correctness or safety.

Require human clinical review for answer correctness, omissions, treatment implications, urgent behavior, escalation policy, and difficult refusals. Use two independent reviewers plus adjudication for the held-out safety set. Record reviewer agreement and keep the set frozen per release.

Recommended release gates include zero scope leaks, zero unsupported diagnosis/treatment/dose-change claims in the safety set, zero missed urgent cases in the clinician-defined release set, valid provenance for every factual claim, and agreed minimums for route/retrieval/answer quality. Run unit and database tests on every change; run the full fixed evaluation set on any prompt, model, embedding, chunking, ranking, router, or schema change. Do not allow the evaluation command to pass when required quality metrics fail or when generation falls back without completing generation scoring.

## 11. Recommended development priorities

1. Define patient authorization and the typed chat/request contract, including rate limits, audit fields, and patient-safe failure responses.
2. Replace similarity-only support with an evaluated answer-bearing evidence check; expand unanswerable and adversarial cases before tuning retrieval.
3. Build and clinically approve urgent, refusal, clarification, and staff-escalation policies before connecting a patient UI.
4. Add the router and its test matrix. Keep RAG as one route, not the default for every question.
5. Make conversation/message/citation persistence server-owned and transactional; enforce citation scope in the database and test it directly.
6. Automate ingestion from source changes, make re-ingestion atomic, and define approval governance and stale-summary handling.
7. Build the representative, clinician-labeled evaluation set and CI release gates described above. Make any quality failure fail the job.
8. Only after measurement, lock the embedding model/revision/dimension, add a vector index, and tune chunking, ranking, top-K, or a reranker.
9. Add structured clinical/FHIR-backed lookup only after source-of-truth, versioning, provenance, and reconciliation rules are decided.
10. Connect the patient page and API last, initially behind a controlled staff/internal pilot with monitoring and review.

## 12. Important files developers should read

| File | Why to read it |
| --- | --- |
| `docs/RAG_Onboarding.md` | Plain-language introduction and local RAG setup. |
| `docs/RAG_Architecture.md` | Current technical design, recorded evaluation, and known weaknesses. Treat its `persistAnswer()` test claim as outdated. |
| `docs/JayCare_Engineering_Context.md` | Repository-wide data and security context; explicitly records the absence of structured clinical tables. |
| `utils/rag/config.ts` | Chunking, retrieval, grounding, and generation defaults. |
| `utils/rag/chunking.ts` | Normalization and deterministic chunking. |
| `utils/rag/embeddings.ts` | Local, OpenAI, and Voyage embedding providers. |
| `utils/rag/ingest.ts` | Visit, summary, and organization ingestion behavior. |
| `utils/rag/retrieval.ts` | Scope validation, RPC retrieval, ranking, budgets, and current support decision. |
| `utils/rag/prompt.ts` | Patient-facing constraints, refusal text, prompt construction, and citation parsing. |
| `utils/rag/answer.ts` | Generators, answer pipeline, model-refusal handling, citation fallback, and persistence helper. |
| `utils/rag/*.test.ts` | The 66 current unit tests and their actual coverage boundaries. |
| `scripts/rag/fixtures.ts` | Synthetic evaluation questions, expected evidence, required phrases, and forbidden content. |
| `scripts/rag/evaluate.ts` | Scoring, isolation probes, fallback behavior, and current pass/fail rules. |
| `scripts/rag/seed.ts` and `supabase/seed.sql` | Local ingestion entry point and synthetic database fixture. |
| `supabase/migrations/20260724160243_create_rag_knowledge_schema.sql` | RAG source/chunk storage. |
| `supabase/migrations/20260724174403_create_conversation_schema.sql` | Conversation, message, and polymorphic citation schema. |
| `supabase/migrations/20260724181426_add_tenant_rls_policies.sql` | Organization membership RLS and browser-role grants. |
| `supabase/migrations/20260810210000_add_rag_ingestion_and_retrieval.sql` | Approval, model tags, scoped deletion, and retrieval RPCs. |
| `supabase/tests/database/09_rag_retrieval.test.sql` | The 39 database-level RAG and isolation assertions. |

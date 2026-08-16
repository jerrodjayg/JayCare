# JayCare RAG — Start Here

A plain-language guide to the retrieval system: what it does, how to run it on
your machine, and how it works internally.

Read this first. When you need exact schemas, policy definitions, evaluation
methodology, or the full list of known weaknesses, go to
[`RAG_Architecture.md`](./RAG_Architecture.md) — that one is the technical
reference. This one is the tour.

---

## 1. What problem this solves

A patient goes home after a visit and has a question: *"When am I supposed to
take my medication?"*

You could send that question straight to an AI model. Don't. The model has never
seen this patient's chart, so it will answer from general medical knowledge and
produce something that sounds authoritative and may be wrong for this person. In
healthcare that is not a quality problem, it's a safety problem.

**RAG — Retrieval Augmented Generation — fixes this by changing the question.**
Instead of asking the model "when should this patient take their medication?", we
first *search this patient's actual documents*, then ask:

> Here are four paragraphs from this patient's discharge instructions.
> Using only these, answer their question. If they don't contain the answer, say
> you don't know.

The model stops being a source of medical facts and becomes a summarizer of
documents we already trust. That's the whole idea.

---

## 2. The one-minute mental model

Our test fixture has a patient, Jamie Rivera, treated for strep throat. Their
discharge instructions contain:

> **Medication** — You have been prescribed amoxicillin 500 mg. Take one capsule
> by mouth every 8 hours, with food, for 10 days.

Jamie asks: *"When am I supposed to take my medication?"*

| Step | What happens |
|---|---|
| 1 | The question is turned into a list of 384 numbers (an **embedding**) that represents its meaning |
| 2 | Every paragraph of Jamie's documents was turned into numbers the same way, ahead of time |
| 3 | We find the paragraphs whose numbers are closest to the question's numbers |
| 4 | The medication paragraph wins — it's *about* medication timing |
| 5 | That paragraph, and a few runners-up, get pasted into a prompt |
| 6 | The model answers **from that text only**, and cites which paragraph it used |

Answer: *"Take one capsule every 8 hours, with food. [S1]"* — and `[S1]` links
back to the exact paragraph it came from, so a provider can verify it.

Now Jamie asks *"Can I take ibuprofen with my antibiotic?"* Nothing in their
documents covers drug interactions. The correct behavior is to refuse:

> *"The information available from this visit does not answer that question.
> Please contact your care team for clarification."*

**Refusing is a feature.** A system that answers everything is a system that
invents things.

---

## 3. Setup

### What you need

| Tool | Why | Check it's there |
|---|---|---|
| **Docker Desktop** | Runs Postgres, Auth, and the API locally | `docker ps` |
| **Node 22+** | The scripts use built-in TypeScript support | `node --version` |
| **Ollama** | Runs the AI model on your machine, free, no API key | `ollama --version` |
| Supabase CLI | Already installed as a project dependency — nothing to do | — |

### Step by step

**1. Start Docker Desktop.** Open the app and wait until it says running. The
next command fails with a confusing error if Docker isn't up yet.

**2. Install Ollama and pull the model.**

```bash
brew install ollama          # macOS. Otherwise: https://ollama.com/download
ollama serve                 # leave this running in its own terminal
ollama pull qwen2.5:7b-instruct
```

That's a 4.7 GB download, so start it before you make coffee. `qwen2.5:7b-instruct`
is an open-source model that runs entirely on your laptop. **No patient text
leaves your machine**, and there's no API bill.

**3. Install dependencies and start the database.**

```bash
npm install
npx supabase start
```

First run pulls several Docker images and takes a few minutes. When it finishes
it prints your local URLs and keys — you need two of them in the next step.

**4. Create `.env.local`** in the project root:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<the publishable key from supabase start>
APP_BASE_URL=http://localhost:3000

RAG_EMBEDDING_PROVIDER=local
RAG_GENERATION_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:7b-instruct
```

`.env.local` is gitignored. Never commit it. See
[`SECURITY_GUIDELINES.md`](../SECURITY_GUIDELINES.md) — and note that JayCare has
no service-role key on purpose, so if you ever find yourself adding one, stop and
ask why.

**5. Load the schema and the test data.**

```bash
npx supabase db reset
```

This wipes the local database, replays every migration, and loads
`supabase/seed.sql` — a set of **entirely fabricated** patients and clinics. There
is no real patient data in this repository and there never should be.

**6. Turn the documents into searchable vectors.**

```bash
npm run rag:seed
```

The first run downloads the embedding model (~130 MB) and takes about a minute.
Later runs are fast. Running it twice is safe — it replaces its own output rather
than duplicating it.

**7. Check that it works.**

```bash
npm run rag:evaluate
```

You should see, at the end:

```
  retrieval recall@K : 100.0%  (9 answerable questions)
  retrieval MRR      : 0.731
  grounding correct  : 12/12
  factual phrase hit : 9/9
  answer leaks       : 0 (must be 0)
  isolation probes   : PASS
```

If you got that, everything works. `answer leaks: 0` is the one that must never
change — see §6.

---

## 4. How it works

Two separate phases. Documents get prepared **once**, ahead of time. Questions
get answered **live**.

```mermaid
flowchart TD
    subgraph prep["Ahead of time — ingestion"]
        A[Visit documents<br/>and clinic knowledge] --> B[Split into chunks]
        B --> C[Convert each chunk<br/>to 384 numbers]
        C --> D[(Store in Postgres<br/>with pgvector)]
    end
    subgraph live["Live — answering"]
        E[Patient question] --> F[Convert to 384 numbers]
        F --> G[Search this visit's chunks]
        F --> H[Search approved<br/>clinic knowledge]
        G --> I[Rank together]
        H --> I
        I --> J{Good enough<br/>evidence?}
        J -->|No| K[Refuse.<br/>No model is called]
        J -->|Yes| L[Ask the model<br/>using only these chunks]
        L --> M[Answer + citations]
    end
    D -.provides.-> G
    D -.provides.-> H
```

### Phase 1 — Ingestion

**Chunking** (`utils/rag/chunking.ts`). A discharge instruction sheet is too big
to be one search result — if you match it, you match everything in it. So we cut
documents into pieces of roughly 900 characters, splitting at paragraph breaks
where possible, with 150 characters of overlap between neighbours so an
instruction that straddles a boundary is still findable from both sides. Runt
fragments under 120 characters get merged backwards; tiny chunks embed badly and
crowd out real results.

**Embedding** (`utils/rag/embeddings.ts`). Each chunk goes through
`bge-small-en-v1.5`, a small open-source model that converts text into 384
numbers capturing its meaning. Text about medication timing lands near other text
about medication timing, even with no words in common. This runs locally.

> **The one rule about embeddings:** vectors are only comparable within the same
> model. Switch embedding models and every stored vector becomes meaningless — you
> must re-embed everything. That's why each chunk is tagged with the model that
> produced it.

**Storage.** Vectors go into Postgres via the `pgvector` extension. Visit
documents become `document_chunks`; clinic knowledge becomes
`organization_chunks`.

### Phase 2 — Answering

**Clean the question** (`normalizeQuestion` in `retrieval.ts`). Length limit,
control characters stripped, `[S1]`-style markers neutralized so a patient can't
type something that impersonates a citation. Length is checked *before*
whitespace is collapsed — otherwise a megabyte of spaces would shrink under the
limit and still reach the model.

**Two searches, deliberately** (`match_document_chunks` and
`match_organization_chunks`). One searches *this visit's* documents. The other
searches the clinic's general knowledge — and only rows a provider has
**approved**. They're separate because they answer different kinds of question:
"what's my dose?" is personal; "what number do I call?" is not.

**Rank them together** (`retrieveContext`). Results are merged and sorted by
similarity, with visit chunks multiplied by 1.15. If Jamie asks about medication,
their own prescription should beat the clinic's general medication leaflet. It's
a weight rather than a hard rule, so a much better clinic match can still win.
Then we pack the top chunks into a character budget — the model receives only
what retrieval justified, nothing more.

**Refuse or answer** (`answerPatientQuestion` in `answer.ts`). If nothing clears
the evidence bar, the code returns the refusal string **without calling any
model**. There is no opportunity to hallucinate because nothing is asked. (Read
§6 before trusting this — it does not currently work the way it's supposed to.)

**Cite** (`parseCitations` in `prompt.ts`). The model is told to mark claims with
`[S1]`, `[S2]`. Those get mapped back to chunk IDs and stored, so any sentence in
an answer can be traced to the paragraph it came from. Invented labels like `[S9]`
against four sources are dropped, never guessed at.

---

## 5. Isolation — the part that matters most

Three patients' documents live in one database. Nothing may cross between them.
Every search is filtered on **three** values, not one:

| Filter | Stops |
|---|---|
| `organization_id` | Northside Clinic seeing Lakeview Urgent Care's data |
| `patient_id` | One patient seeing another's records |
| `visit_id` | **This** visit's answer being contaminated by a different visit |

That third one is easy to underestimate. Jamie has two visits: strep throat
(amoxicillin) and a blood-pressure check (lisinopril). Asking "what's my
medication?" in the context of the strep visit must return amoxicillin only.
Leaking lisinopril would be a real clinical error, and database row-level
security would **not** catch it — as far as the database is concerned, both rows
belong to a patient this staff member may legitimately read.

So there are two independent layers:

1. **Row-level security** in Postgres blocks cross-organization access, enforced
   by the database itself regardless of what the application asks for.
2. **Explicit filters** in the search functions handle patient and visit scoping.

The test fixture is built to make failures visible rather than theoretical: a
second visit with a different drug, a second organization with a different phone
number, and one deliberately **unapproved** clinic document. If any isolation
rule breaks, a test question returns a specific wrong answer we're watching for.

---

## 6. What doesn't work yet

Read this before you trust the system. Being straight about limits is the point
of writing them down.

**The evidence floor doesn't actually fire.** The design says a question with weak
retrieval is refused in code before any model runs. Measurement showed that
threshold never triggers, and can't be tuned to. Questions that *should* be
refused score 0.618–0.671; questions correctly answered start at 0.490 — the
ranges overlap, so no cut-off separates them. The cause is structural: similarity
measures whether text is *about* the same topic, not whether it *answers* the
question. "Can I take ibuprofen with my antibiotic?" is genuinely about
antibiotics.

Today every refusal comes from the model choosing to follow its instructions.
That worked on all three test cases, but it's three cases and one model.
**Replacing this with a real support check is the top priority.**

**The corpus is tiny.** Nine synthetic documents, eleven chunks. Retrieval scores
100% partly because we retrieve most of the corpus every time. Treat isolation
results as meaningful and retrieval quality scores as provisional.

**Approval is weaker than it looks.** Any organization member can approve clinic
knowledge — it doesn't require an admin — and approved content can still be edited
afterwards without re-review. Open decision, tracked in `RAG_Architecture.md`.

**There is no patient login yet.** Patients aren't authenticated users, so nothing
patient-facing can reach this pipeline today. It currently runs through staff
sessions and the evaluation harness.

---

## 7. Where things live

| Path | What it does |
|---|---|
| `utils/rag/chunking.ts` | Splits documents into overlapping pieces |
| `utils/rag/embeddings.ts` | Text → vectors; swappable provider |
| `utils/rag/ingest.ts` | Chunk, embed, store; safe to re-run |
| `utils/rag/retrieval.ts` | Question → scoped, ranked evidence |
| `utils/rag/prompt.ts` | Builds the prompt; parses `[S#]` citations |
| `utils/rag/answer.ts` | Refuse-or-generate; saves the answer |
| `utils/rag/config.ts` | Every tunable number, in one place |
| `scripts/rag/seed.ts` | Ingests the fixture (`npm run rag:seed`) |
| `scripts/rag/evaluate.ts` | Scores the pipeline (`npm run rag:evaluate`) |
| `scripts/rag/fixtures.ts` | The 12 evaluation questions and expected answers |
| `supabase/migrations/` | Schema, security policies, search functions |
| `supabase/seed.sql` | Fabricated test data |

**Commands**

```bash
npm run rag:seed        # ingest documents
npm run rag:evaluate    # score the pipeline
npm run test:unit       # fast, no database needed
npm run test:db         # database security tests (needs Docker)
npm run lint
```

---

## 8. Tuning

Every number lives in `utils/rag/config.ts` and can be overridden by an
environment variable, so you can sweep parameters without editing code.

| Variable | Default | Meaning |
|---|---|---|
| `RAG_CHUNK_TARGET_CHARACTERS` | 900 | Preferred chunk size |
| `RAG_CHUNK_OVERLAP_CHARACTERS` | 150 | Overlap between neighbours |
| `RAG_VISIT_TOP_K` | 6 | Visit chunks fetched per question |
| `RAG_ORGANIZATION_TOP_K` | 4 | Clinic chunks fetched per question |
| `RAG_MINIMUM_SIMILARITY` | 0.3 | Below this, treated as noise |
| `RAG_GROUNDING_FLOOR` | 0.42 | Refusal threshold (see §6 — doesn't fire) |
| `RAG_CONTEXT_CHARACTER_BUDGET` | 6000 | Max context sent to the model |
| `RAG_VISIT_PRIORITY_WEIGHT` | 1.15 | How much visit evidence outranks clinic |

These defaults were educated guesses that have now survived one real measurement.
They are not tuned.

**Swapping providers.** `RAG_EMBEDDING_PROVIDER` accepts `local`, `openai`, or
`voyage`; `RAG_GENERATION_PROVIDER` accepts `ollama`, `anthropic`, or `extractive`
(no model at all — useful for testing plumbing). Anything other than
`local`/`ollama` sends patient text to a third party, which is a compliance
decision, not a config change. Changing the *embedding* provider requires
re-running `npm run rag:seed`.

---

## 9. Troubleshooting

**`supabase start` hangs or errors.** Docker Desktop isn't running.

**Seeding refuses with "must only run against a local database".** Working as
intended — that guard stops fixture accounts being created anywhere but a local
throwaway stack. Check your `NEXT_PUBLIC_SUPABASE_URL` points at `127.0.0.1`.

**`rag:evaluate` hangs or fails to connect.** Ollama isn't running. Start
`ollama serve` and confirm with `curl http://127.0.0.1:11434/api/tags`.

**First run is very slow.** Expected — the embedding model downloads once and the
7B model needs to load into memory. Subsequent runs are much faster.

**Answers changed between runs.** Generation temperature is 0.2, not 0 — small
wording differences are normal. Retrieval is deterministic, so if *which chunks
came back* changed, something real changed.

---

## 10. Glossary

**Embedding** — a list of numbers representing text's meaning, so similarity can
be computed mathematically.

**Vector / cosine similarity** — the embedding, and the measure of how close two
of them are. 1.0 is identical, 0 is unrelated.

**Chunk** — one searchable piece of a document.

**pgvector** — the Postgres extension that stores vectors and searches them.

**Top-K** — how many results a search returns.

**Grounding** — answering only from retrieved text rather than from the model's
own knowledge.

**Citation `[S1]`** — a marker tying a sentence back to the chunk it came from.

**RLS (Row-Level Security)** — Postgres rules controlling which rows a user can
see, enforced by the database itself.

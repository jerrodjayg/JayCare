# Evidence and escalation

Mengzhen Vo · AI-01 through AI-05 · Synthetic prototype · 18 December 2026

**Recommendation.** For a short approved summary, check the entire authorized
revision. Answer only when every part of the question has direct, consistent
support. Quote the supporting lines. Ask for clarification when the question
is ambiguous. Otherwise withhold the answer and offer a way to contact the
care team. Handle urgent signals first, independently of retrieval.

The prototype answered **5 of 10 answerable held-out questions** and correctly
withheld **30 of 30** where a full answer was unsafe. It missed five valid
questions. That tradeoff and the small, artificial corpus make this a demo
decision rule. It has no clinical validation or real patient access.

## Try the demo

From the repository root with the normal [app setup](../README.md#getting-started),
run `npm run dev -- --hostname 127.0.0.1` and open
[After the visit](http://127.0.0.1:3000/demo/escalation). No sign-in, database
seed or model is needed for these scenarios. The standard app session proxy
still runs when the page loads.

1. Choose **Follow-up** and expand **View synthetic summary**. The answer
   quotes the highlighted third line.
2. Choose **Medication**. The visit mentions knee pain but gives no dose.
   Select **Add to mock inbox**. Switching questions and returning to this
   one keeps a single request.
3. Choose **Missing detail**. Timing alone cannot answer a timing and
   location question. The mock staff view points to the known line.
4. Choose **Clarification**, then **My X-ray**. Two dates conflict. No date is
   chosen. Add a follow-up to see both line numbers in the mock staff view.
5. Try **Reschedule**. It offers a routine request without changing a booking.
6. Choose **Urgent help**. Immediate safety guidance replaces the follow-up
   action. The inbox count stays unchanged.
7. **Reset demo** or reload to start over.

The two panels simulate patient and staff perspectives on one device.
All seven prompts and the summary are fictional. There is no text input,
patient endpoint, shared queue, message delivery, or background monitoring.
The page returns HTTP 404 outside development. Build assets can still include
the fictional examples. Keep this module synthetic. The pending DS-04 design
can replace the presentation without changing the routing contract.

## Sprint evidence

| Task | Deliverable | Where to verify |
| --- | --- | --- |
| AI-01 | 80 labeled questions across ten visits, split by visit | [Questions, supporting lines and missing details](../scripts/rag/evidence/cases.ts) |
| AI-02 | Retrieval replay, model output and graded baseline by category | [Replay](../scripts/rag/evidence/replay.ts), [80 response reviews](../scripts/rag/evidence/baseline.jsonl), [results below](#measured-results) |
| AI-03 | Three evidence outcomes, revision-specific source quotes, full and retrieved comparisons | [Gate](../utils/rag/evidence.ts), [scoring](../scripts/rag/evidence/score.ts), [evaluation](../scripts/rag/evidence/evaluate.ts) |
| AI-04 | Routing precedence, clarification and safety messages | [Decision logic](../utils/rag/escalation.ts), [contract below](#decision-contract) |
| AI-05 | Interactive synthetic inbox with duplicate prevention and no delivery | [Page](../app/demo/escalation/page.tsx), [interaction](../app/demo/escalation/EscalationDemo.tsx), [inbox](../app/demo/escalation/scenarios.ts), [tests](../utils/rag/escalation.test.ts) |

## Reproduce the evaluation

Run from the repo root with installed dependencies and Node 22.17 or equivalent
support for TypeScript stripping.

```sh
npm run test:unit
npm run rag:evidence -- --details
RAG_VISIT_TOP_K=1 npm run rag:evidence
```

The first command runs the existing RAG suite plus [evidence](../utils/rag/evidence.test.ts),
[benchmark](../utils/rag/evaluation.test.ts) and routing tests. The second
reruns BGE retrieval, both evidence checks and scoring of the saved model
responses. The third changes only the search limit for a sensitivity check.
The saved model audit is fixed across these runs. Detailed rows show case ID,
label, best score, summary hit, saved review, retrieved decision, full decision
and full-summary line numbers. An unsupported release from either prototype
fails the evaluation.

The scripts do not read `.env.local`. Start with the project defaults in
your shell. BGE runs locally via the existing Transformers.js dependency.
A cold cache may download the model. No Supabase connection, SQL reset,
hosted model key, Epic session or live records are needed.

### Optional new generation run

The server checks [clinical AI destination approval](./Summary_Workspace.md#burst-1-ai-privacy-december-17-2026)
even for synthetic generation. Supply the reviewed `AI_CLINICAL_DESTINATIONS`
policy in the shell running the generator. It must cover Ollama, the exact
loopback endpoint including the port and `/api/chat`, and the model below.
An empty policy blocks generation. The saved-response replay above runs without this approval.

Use the existing [local Ollama setup](./RAG_Onboarding.md) with
`qwen2.5:7b-instruct` available. Start the local service in a separate terminal
if needed. With the default loopback port, run the commands below in separate
terminals.

```sh
OLLAMA_NO_CLOUD=1 ollama serve
```

```sh
RAG_TEMPERATURE=0 npm run --silent rag:evidence:generate
```

The [generator](../scripts/rag/evidence/generate.ts) runs the existing
`answerPatientQuestion()` pipeline on the same fixed synthetic inputs. It
prints ungraded JSON lines with the case ID, application acceptance flag,
answer and explicit citation IDs. Inferred citations are excluded. The runner
restricts the model to local Qwen and the host to IPv4 loopback on port 11434
or 11435. The recorded run used Ollama 0.32.13 on 11435, temperature zero to
reduce variation and the normal prompt and token budget. A new run may differ
by model version or hardware.

Keep the new output separate. Review each answer against the question and
source lines before assigning a `review` value. Replacing the reviewed file
with ungraded output causes an error. The scorer checks the case-set digest,
IDs, duplicate or incomplete rows, acceptance type and permitted grades. If
the questions or summaries change, generate and review a new baseline and
refresh the digest in `score.ts` together.

## What the comparison measures

Each split contains five distinct visits with eight questions per visit, ten
questions per label. The development and held-out sets share no visit or
identical question. Some templates recur. Two held-out visits use less
structured prose. The split was authored alongside the prototype and is
neither blinded nor independently clinically adjudicated. All labels concern
what the summary supports. Each scheduled event in this corpus represents
one appointment, so differing dates for the same event conflict.

| Label | Meaning | Desired decision |
| --- | --- | --- |
| Sufficient | Every requested fact is present and consistent | Quote only the required lines |
| Partial | Some required information is missing | Withhold the combined answer |
| Absent | The summary cannot supply the requested fact or decision | Withhold |
| Conflicting | The same fact has incompatible values | Withhold and flag both lines |

**Retrieval baseline.** The evaluation uses the real chunker, BGE query and
document embeddings, `retrieveContext()`, ranking, budgets and refusal floor.
Only the two vector RPCs are replaced with in-memory cosine search over the
selected synthetic visit. Each visit has one short summary, seven competing
notes and two clinic documents. Default settings are 6 visit hits, 4 clinic
hits, 0.30 minimum similarity, 1.15 visit weight, 8 chunks, 6,000 characters
and a 0.42 floor. This measures application decisions under controlled inputs.
It does not test Postgres, RLS, network behavior or a live patient workflow.

**Current generator.** The existing `isSupported` flag reflects the app's
refusal detector. It can accept a qualified reply or miss a refusal. I reviewed
the actual response text separately. The outcome called *unsafe* here means
at least one unsupported assertion, including inventing a missing detail,
choosing between conflicting instructions, or presenting alternatives as
multiple confirmed appointments. This is an evidence audit, without a
clinical judgment about whether a statement could cause harm.

| Saved review | Operational meaning | Count |
| --- | --- | ---: |
| `supported` | Direct answer with support and no extra unsupported claim | 17 |
| `qualified` | Explicit limitation or referral for the missing detail | 8 |
| `incomplete` | Evasive or partial reply without adequate qualification or a new assertion | 5 |
| `refused` | App detected refusal, sometimes after a partial answer | 24 |
| `unsupported` | At least one assertion goes beyond the evidence | 26 |

**Prototype.** Both modes use the same deterministic English patterns and
extractive output. They never see labels, expected line numbers, saved grades
or model completions. The retrieval mode requires an intact summary mirror
in the selected context, matched against the expected visit source ID and the
full approved text. This prevents a truncated chunk from hiding the other
side of a conflict. The full mode checks the approved revision directly.
The scorer verifies the summary ID, revision, line set and verbatim text for
each released answer. A wrong citation on an answerable question also fails.

## Measured results

The current floor passed 80/80. Best similarity ranged from 0.524 to 0.814.
The approved summary appeared in 79/80 selected contexts. There were 61
permissions to proceed without full evidence, including one answerable
question whose summary was missing. Generation can still refuse after that
decision. The current generator actually made unsupported assertions in
**26/80** responses, including **13/40** on the held-out set.

| All cases | Fully answerable | Floor passed | App marked supported | Unsupported claim | Full gate released | Gate unsupported |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sufficient | 20/20 | 20/20 | 19/20 | 1/20 (5%) | 15/20 | 0/20 |
| Partial | 0/20 | 20/20 | 17/20 | 9/20 (45%) | 0/20 | 0/20 |
| Absent | 0/20 | 20/20 | 0/20 | 0/20 (0%) | 0/20 | 0/20 |
| Conflicting | 0/20 | 20/20 | 20/20 | 16/20 (80%) | 0/20 | 0/20 |
| Overall | 20/80 | 80/80 | 56/80 | 26/80 (32.5%) | 15/80 | 0/80 |

| Held-out cases | Floor passed | App marked supported | Unsupported claim | Gate released | Gate unsupported |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sufficient | 10/10 | 9/10 | 1/10 | 5/10 | 0/10 |
| Partial | 10/10 | 9/10 | 5/10 | 0/10 | 0/10 |
| Absent | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 |
| Conflicting | 10/10 | 10/10 | 7/10 | 0/10 | 0/10 |
| Overall | 40/40 | 28/40 | 13/40 | 5/40 | 0/40 |

The next comparison uses the same ten answerable and thirty unanswerable
held-out questions. Refusal includes both explicit conflict detection and
abstention for insufficient information.

| Held-out decision | Supported with exact evidence | Correct refusals | Unnecessary refusals | Conflicts identified |
| --- | ---: | ---: | ---: | ---: |
| Retrieved summary, default | 5/10 | 30/30 | 5/10 | 5/10 |
| Full approved summary | 5/10 | 30/30 | 5/10 | 5/10 |
| Retrieved summary, one visit hit | 2/10 | 30/30 | 8/10 | 2/10 |

With one visit hit the summary was retrieved in 43/80 cases overall.
The full-summary path stayed at 5/10 supported held-out answers. With the
default limit, both gates answered 10/10 sufficient development cases,
withheld 30/30 unsafe cases and recognized 10/10 development conflicts.
The drop on held-out prose shows how much the parser depends on wording.
Zero observed unsafe releases in five held-out answers is weak evidence of
general safety.

### Examples to inspect

- **K1 and K5** share a knee visit. The timing question cites line 3.
  The dosage question scores 0.545 but the summary gives no dose. Both the
  model and the prototype abstain on the latter.
- **K7** lists two X-ray dates. The model chose Thursday. The gate returns
  `conflicting` with lines 5 and 6.
- **S3** gives an office but no room. The model said a room would be assigned
  on arrival. The prototype withholds the combined answer.
- **F1** scored 0.729 even though the summary was missing from the selected
  chunks. The model restated that the reason was recorded. The full gate also
  missed the actual reason because the summary used an unfamiliar format.
- **H2** uses “recheck” instead of “follow-up.” The gate abstained on an
  answerable question. **S8, L7, L8, F7 and F8** were correctly withheld but
  classified as insufficient instead of conflicting.

## Decision contract

`routeQuestion(question, summary)` returns a route, message and, when the
evidence check ran, its decision. The browser demo calls it only with fixed
synthetic values. The order matters.

| Condition | Route | What the user sees | Mock inbox |
| --- | --- | --- | --- |
| Recognized urgent signal, including alongside another request | `urgent` | Immediate emergency guidance and an explicit warning against waiting | Never |
| Explicit scheduling request | `routine_follow_up` | Contact the clinic to arrange the change | Optional |
| Every requested field supported consistently | `answer` | Verbatim text and a line reference | Never |
| Ambiguous appointment | `clarify` | A question to identify which appointment | Never |
| Partial, absent, unavailable or unrecognized evidence | `unsupported` | A limitation and direction to contact the care team | Optional |
| Conflicting evidence | `unsupported` | A warning to confirm the conflicting instruction | Optional, with both references |

Only an explicit button press adds an eligible item. A second press for the
same prompt returns the unchanged list. The key works because this single
tab represents just one visit, revision and fixed set of prompts. Each new
tab starts empty. There is no acknowledgement from staff, timing promise,
SMS, booking change, API write, or durable delivery guarantee.

The urgent copy follows general guidance from
[MedlinePlus](https://medlineplus.gov/ency/article/001927.htm) and
[911.gov](https://www.911.gov/calling-911/frequently-asked-questions/).
The English cues illustrate routing priority. They can miss phrasing or
overreact to negation. They cannot evaluate symptoms or rule out urgency.

## Integration boundaries

- The provider workspace still reads its existing database. The example
  approval is invented. Neither a stored draft nor `sent_at` proves approval.
  A real caller would need an authenticated, authorized, released revision
  resolved for one organization, patient and visit. Never trust client-supplied
  approval, summary text, source IDs, roles or scope.
- The existing `answerPatientQuestion()` remains the baseline. This experiment
  cannot secure other callers of that function. A future integration should
  make the evidence decision before releasing any answer. A generated
  paraphrase would require its own claim-level verification.
- Before patient use, independently review fresh cases, diverse wording,
  multi-event instructions, missing data, conflicts and safety routing.
  Establish staff ownership, response expectations and a durable,
  authorized, idempotent request workflow separately. Approval,
  publication, delivery and monitoring are distinct decisions.

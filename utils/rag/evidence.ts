// Prototype for short, line-oriented, provider-approved summaries. The caller
// supplies ONE authorized revision. No embeddings, model or fixture labels here.
import type { RetrievedChunk } from "./retrieval.ts";

export type SummaryRevision = {
  id: string;
  /** The visit_sources mirror has its own ID, distinct from summaries.id. */
  mirrorSourceId?: string;
  revision: number;
  status: "approved" | "draft";
  lines: readonly string[];
};

export type EvidenceReference = {
  summaryId: string;
  revision: number;
  line: number;
  quote: string;
};

export type EvidenceDecision =
  | { status: "supported"; references: EvidenceReference[] }
  | { status: "conflicting"; references: EvidenceReference[] }
  | {
      status: "insufficient";
      reason: "unavailable" | "ambiguous" | "missing" | "partial" | "unrecognized";
      references: EvidenceReference[];
    };

function insufficient(
  reason: Extract<EvidenceDecision, { status: "insufficient" }>["reason"],
  references: EvidenceReference[] = [],
): EvidenceDecision {
  return { status: "insufficient", reason, references };
}

// Each field describes ONE event. For scheduled tests the test name is part
// of the key, so a date for an X-ray cannot answer a question about an MRI.
type Field =
  | "reason"
  | "therapy"
  | "return"
  | "location"
  | "clinician"
  | "referral"
  | "bring"
  | "medication"
  | "rapid-result"
  | `date:${string}`;

const normalize = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\bfollow[ -]?up\b/g, "follow up")
    .replace(/\bx[ -]?rays?\b/g, "x-ray");

type Rule = [RegExp, Field];
const facts: Rule[] = [
  [/^(?:you were|patient was) seen for ([\w -]+)\.$/, "reason"],
  [/^((?:physical|occupational|speech) therapy) was recommended\.$/, "therapy"],
  [
    /^follow up in ((?:[1-9]\d?|one|two|three|four|five|six|seven|eight|nine|ten|a) (?:days?|weeks?|months?))\.$/,
    "return",
  ],
  [/^your follow up is at ((?:the )?[a-z -]+ (?:office|clinic|hospital|center))\.$/, "location"],
  [/^your follow up clinician is (dr\. [a-z'-]+)\.$/, "clinician"],
  [/^your referral is to ([\w -]+)\.$/, "referral"],
  [/^bring ([\w -]+)\.$/, "bring"],
  [/^your medication is ([a-z]+(?:-[a-z]+)*)\.$/, "medication"],
  [/^your rapid test was (positive|negative)\.$/, "rapid-result"],
];

const requests: Rule[] = [
  [/^(?:why was i seen|what was i seen for|what was the reason for (?:my|this) visit)$/, "reason"],
  [/^what (?:kind of )?therapy was recommended$/, "therapy"],
  [
    /^(?:when|how soon) (?:should|do) i (?:need to )?(?:follow up|come back|return)(?: for (?:a |my )?follow up(?: appointment)?)?$/,
    "return",
  ],
  [/^when is my follow up(?: appointment)?$/, "return"],
  [
    /^where (?:is my follow up(?: appointment)?|should i follow up|do i follow up|do i go for (?:my )?follow up)$/,
    "location",
  ],
  [
    /^who (?:is my follow up clinician|will see me(?: at follow up)?|is seeing me at follow up)$/,
    "clinician",
  ],
  [/^(?:(?:where|which clinic) was i referred(?: to)?|where is my referral)$/, "referral"],
  [/^what (?:should i|do i need to|do i|must i) bring(?: to (?:my|the) appointment)?$/, "bring"],
  [/^(?:what|which) (?:medication|medicine) (?:is|was) listed$/, "medication"],
  [/^what was (?:my|the) rapid test result$/, "rapid-result"],
];

function scheduledEventKey(name: string): Field {
  const event = name.replace(/ appointment$/, "");
  return /^(follow up|return)( visit)?$/.test(event) ? "return" : `date:${event}`;
}

function requestedField(text: string): Field | undefined {
  const known = requests.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  const test =
    /^(?:when|which day|what day|what date) is (?:my|the) ([a-z-]+(?: [a-z-]+){0,2}?)(?: scheduled(?: for)?)?$/.exec(
      text,
    );
  return test ? scheduledEventKey(test[1]) : undefined;
}

const daysInMonth = new Map([
  ["january", 31],
  ["february", 29],
  ["march", 31],
  ["april", 30],
  ["may", 31],
  ["june", 30],
  ["july", 31],
  ["august", 31],
  ["september", 30],
  ["october", 31],
  ["november", 30],
  ["december", 31],
]);

function isDate(value: string) {
  if (/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.test(value)) return true;
  const match = /^([a-z]+) ([1-9]\d?)$/.exec(value);
  return match && Number(match[2]) <= (daysInMonth.get(match[1]) ?? 0);
}

function readFact(line: string): [Field, string] | undefined {
  const text = normalize(line);
  if (
    /\b(?:unknown|unspecified|undecided|unavailable|pending|to be|be determined|none|tbd|tba|not|either|or|cancelled|canceled|discontinued)\b/.test(
      text,
    )
  ) {
    return undefined;
  }
  for (const [pattern, key] of facts) {
    const match = pattern.exec(text);
    if (match) return [key, match[1]];
  }
  const test = /^your ([a-z-]+(?: [a-z-]+){0,2}) is scheduled for (.+)\.$/.exec(text);
  if (!test || !isDate(test[2])) return undefined;
  // Keep relative and calendar instructions together. With no visit date,
  // the two formats cannot safely be reconciled.
  return [scheduledEventKey(test[1]), test[2]];
}

function requestedFields(question: string) {
  // Interpret coordinated follow-up requests as two obligations. A missing
  // clause, extra qualification, or unsupported second question blocks release.
  const combined =
    /^(?:when and where|where and when) (?:should i follow up|is my follow up(?: appointment)?)$/;
  if (combined.test(question)) {
    return { fields: ["return", "location"] as const, needsReturnDate: false };
  }
  const clauses = question.split(/,? and |\? /);
  const fields = clauses.map(requestedField);
  const needsReturnDate = clauses.some(
    (clause, i) => fields[i] === "return" && /\b(?:day|date|scheduled)\b/.test(clause),
  );
  return { fields, needsReturnDate };
}

export function assessEvidence(
  question: string,
  summary: SummaryRevision | null,
): EvidenceDecision {
  if (
    !summary ||
    summary.status !== "approved" ||
    !summary.id.trim() ||
    !Number.isSafeInteger(summary.revision) ||
    summary.revision < 1 ||
    !summary.lines.length
  ) {
    return insufficient("unavailable");
  }
  if (question.length > 1000) return insufficient("unrecognized");
  const text = normalize(question).replace(/[?.]$/, "");
  if (/^(?:when|where|what time) is (?:it|that|my appointment)$/.test(text)) {
    return insufficient("ambiguous");
  }
  const { fields, needsReturnDate } = requestedFields(text);
  if (fields.every((field) => !field)) return insufficient("missing");

  const index = new Map<Field, Map<string, EvidenceReference>>();
  let incomplete = false;
  for (const [position, quote] of summary.lines.entries()) {
    const fact = readFact(quote);
    if (!fact) {
      // An unparsed instruction might contradict one we understood.
      incomplete = true;
      continue;
    }
    const [field, value] = fact;
    const entries = index.get(field) ?? new Map<string, EvidenceReference>();
    if (!entries.has(value)) {
      entries.set(value, {
        summaryId: summary.id,
        revision: summary.revision,
        line: position + 1,
        quote,
      });
    }
    index.set(field, entries);
  }

  const references: EvidenceReference[] = [];
  let missing = false;
  for (const field of new Set(fields)) {
    const matches = field && index.get(field);
    if (!matches) {
      missing = true;
    } else if (matches.size > 1) {
      return { status: "conflicting", references: [...matches.values()] };
    } else if (field === "return" && needsReturnDate && ![...matches.keys()].every(isDate)) {
      missing = true;
    } else {
      references.push(...matches.values());
    }
  }
  if (incomplete) return insufficient("unrecognized");
  if (missing || references.length === 0) {
    return references.length ? insufficient("partial", references) : insufficient("missing");
  }
  return { status: "supported", references };
}

// Retrieval is allowed to lose recall, never to silently hide a contradiction.
// A stale mirror, an isolated excerpt or a clinic policy cannot vouch for a
// complete approved revision. This prototype accepts one intact summary chunk.
export function assessRetrievedEvidence(
  question: string,
  summary: SummaryRevision,
  chunks: readonly RetrievedChunk[],
): EvidenceDecision {
  const mirrors = chunks.filter(
    (chunk) => chunk.sourceScope === "visit" && chunk.sourceType === "visit_summary",
  );
  const intact =
    mirrors.length === 1 &&
    summary.mirrorSourceId?.trim() &&
    mirrors[0].sourceId === summary.mirrorSourceId &&
    mirrors[0].chunkIndex === 0 &&
    mirrors[0].content === summary.lines.join("\n");
  return assessEvidence(question, intact ? summary : null);
}

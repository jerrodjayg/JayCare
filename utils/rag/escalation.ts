import { assessEvidence, type EvidenceDecision, type SummaryRevision } from "./evidence.ts";

export type FollowUpDecision =
  | { route: "urgent" | "routine_follow_up"; message: string }
  | {
      route: "answer";
      evidence: Extract<EvidenceDecision, { status: "supported" }>;
      message: string;
    }
  | {
      route: "clarify" | "unsupported";
      evidence: Exclude<EvidenceDecision, { status: "supported" }>;
      message: string;
    };

// Illustrative English cues for a fixed synthetic demo, not validated triage.
// Safety takes precedence over a simultaneous administrative or factual request.
const urgentCues = [
  /\b(?:emergency|911|chest (?:pains?|pressure)|passed out|unconscious|overdose)\b/,
  /\b(?:can'?t|can ?not|unable to|struggling to|hard to) (?:breathe|catch my breath)\b/,
  /\b(?:(?:difficulty|trouble|hard time) breathing|short(?:ness)? of breath)\b/,
  /\b(?:severe (?:pain|bleeding)|bleeding (?:won'?t|will not) stop|(?:face|tongue|throat) (?:is )?swelling)\b/,
  /\b(?:suicid(?:e|al)|(?:hurt|kill) myself)\b/,
];

const routine =
  /^(?:(?:can|could) (?:i|we|you) |please |i (?:need|want) to )?(?:reschedule|move|book|schedule|change) (?:my |a |the )?(?:follow up(?: appointment)?|appointment)[?.!]?$/;

export function routeQuestion(question: string, summary: SummaryRevision | null): FollowUpDecision {
  const text = question
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[-\s]+/g, " ")
    .trim();
  if (urgentCues.some((pattern) => pattern.test(text))) {
    return {
      route: "urgent",
      message:
        "Call your local emergency number now (911 in the US). Do not wait for a reply here. This inbox is not monitored.",
    };
  }
  if (question.length <= 1000 && routine.test(text)) {
    return {
      route: "routine_follow_up",
      message:
        "Contact your clinic directly to arrange an appointment. You can try a follow-up request here without changing your appointment.",
    };
  }
  const evidence = assessEvidence(question, summary);
  if (evidence.status === "supported") {
    return {
      route: "answer",
      evidence,
      message: evidence.references.map((ref) => ref.quote).join(" "),
    };
  }
  if (evidence.status === "conflicting") {
    return {
      route: "unsupported",
      evidence,
      message:
        "Two instructions in the summary disagree. Please confirm the correct one with your care team before relying on either.",
    };
  }
  if (evidence.reason === "ambiguous") {
    return {
      route: "clarify",
      evidence,
      message: "Which appointment do you mean?",
    };
  }
  return {
    route: "unsupported",
    evidence,
    message:
      evidence.reason === "partial"
        ? "The summary only answers part of your question. Please check the missing details with your care team."
        : "I can’t verify that from this visit summary. Please ask your care team directly.",
  };
}

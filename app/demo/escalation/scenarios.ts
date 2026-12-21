import { routeQuestion } from "../../../utils/rag/escalation.ts";
import type { SummaryRevision } from "../../../utils/rag/evidence.ts";

// Only these invented scenarios can enter the browser demonstration.
// Keep questions, visit context and decisions together. The UI never accepts
// an answer, urgency level, patient identifier or message from the browser.
export const summary: SummaryRevision = {
  id: "demo-knee",
  revision: 1,
  status: "approved",
  lines: [
    "You were seen for knee pain.",
    "Physical therapy was recommended.",
    "Follow up in two weeks.",
    "Bring your exercise log.",
    "Your X-ray is scheduled for Monday.",
    "Your X-ray is scheduled for Thursday.",
  ],
};

export const prompts = [
  { id: "return", label: "Follow-up", question: "When should I follow up?" },
  { id: "dose", label: "Medication", question: "How much ibuprofen should I take?" },
  { id: "partial", label: "Missing detail", question: "When and where is my follow-up?" },
  { id: "date", label: "Conflicting dates", question: "When is my X-ray?" },
  { id: "clarify", label: "Clarification", question: "When is it?" },
  { id: "move", label: "Reschedule", question: "Could I reschedule my appointment?" },
  {
    id: "urgent",
    label: "Urgent help",
    question: "I can’t breathe. Can I wait for my appointment?",
  },
] as const;

export type PromptId = (typeof prompts)[number]["id"];
export type MockInbox = readonly PromptId[];

export function scenario(id: PromptId) {
  const prompt = prompts.find((item) => item.id === id);
  if (!prompt) throw new Error("Unknown demo scenario.");
  const decision = routeQuestion(prompt.question, summary);
  const reason =
    decision.route === "routine_follow_up"
      ? "Scheduling"
      : decision.route === "unsupported"
        ? decision.evidence.status === "conflicting"
          ? "Conflicting instructions"
          : "Missing information"
        : null;
  return { ...prompt, decision, reason };
}

// The only inbox is one tab's React state for this one synthetic revision.
// Functional state updates also deduplicate double clicks before a re-render.
export function requestFollowUp(inbox: MockInbox, id: PromptId): MockInbox {
  if (inbox.includes(id) || !scenario(id).reason) return inbox;
  return [id, ...inbox];
}

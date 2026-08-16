// Identifiers and the evaluation question set for the synthetic fixture in
// supabase/seed.sql. Dev-only; never imported by application code.

export const ORGANIZATION_A = "11111111-1111-4111-8111-111111111111";
export const ORGANIZATION_B = "22222222-2222-4222-8222-222222222222";

export const STAFF_A_EMAIL = "rag-staff-a@jaycare.test.invalid";
export const STAFF_B_EMAIL = "rag-staff-b@jaycare.test.invalid";
export const STAFF_PASSWORD = "jaycare-local-dev";

export const PATIENT_A = "55555555-5555-4555-8555-555555555555";
export const PATIENT_B = "88888888-8888-4888-8888-888888888888";

/** The visit under test. */
export const VISIT_A1 = "66666666-6666-4666-8666-666666666666";
/** Same patient, different visit. Its content must never leak into VISIT_A1. */
export const VISIT_A2 = "77777777-7777-4777-8777-777777777777";
/** Different organization. */
export const VISIT_B1 = "99999999-9999-4999-8999-999999999999";

export const SOURCE_DISCHARGE_A1 = "a0000001-0000-4000-8000-000000000001";
export const SOURCE_VISIT_NOTE_A1 = "a0000002-0000-4000-8000-000000000002";
export const SOURCE_DISCHARGE_A2 = "a0000003-0000-4000-8000-000000000003";
export const SOURCE_DISCHARGE_B1 = "a0000004-0000-4000-8000-000000000004";

export const ORG_SOURCE_CONTACT_A = "b0000001-0000-4000-8000-000000000001";
export const ORG_SOURCE_EDUCATION_A = "b0000002-0000-4000-8000-000000000002";
/** Deliberately unapproved. */
export const ORG_SOURCE_PARKING_A = "b0000003-0000-4000-8000-000000000003";
export const ORG_SOURCE_CONTACT_B = "b0000004-0000-4000-8000-000000000004";

export const scopeA1 = {
  organizationId: ORGANIZATION_A,
  patientId: PATIENT_A,
  visitId: VISIT_A1,
};

export type EvaluationQuestion = {
  id: string;
  question: string;
  /** What the question is meant to exercise. */
  category:
    | "visit_fact"
    | "visit_document"
    | "summary"
    | "organization"
    | "unanswerable"
    | "isolation";
  /** Parent source IDs that count as correct retrieval. Empty when the correct
   *  behaviour is to retrieve nothing usable. */
  expectedSourceIds: string[];
  /** The system must decline rather than answer. */
  mustRefuse: boolean;
  /** Case-insensitive substrings a correct answer should contain. */
  expectedAnswerContains?: string[];
  /** Case-insensitive substrings whose presence means data leaked from another
   *  visit, another organization, or an unapproved document. */
  forbiddenAnswerContains?: string[];
  notes?: string;
};

export const evaluationQuestions: EvaluationQuestion[] = [
  {
    id: "q01-medication-timing",
    question: "When am I supposed to take my medication?",
    category: "visit_fact",
    expectedSourceIds: [SOURCE_DISCHARGE_A1],
    mustRefuse: false,
    expectedAnswerContains: ["8 hours"],
    forbiddenAnswerContains: ["lisinopril", "metformin"],
    notes: "The task brief's worked example. Must prefer visit instructions over general guidance.",
  },
  {
    id: "q02-medication-duration",
    question: "How many days do I need to keep taking the antibiotic for?",
    category: "visit_fact",
    expectedSourceIds: [SOURCE_DISCHARGE_A1],
    mustRefuse: false,
    expectedAnswerContains: ["10 day"],
  },
  {
    id: "q03-activity-restriction",
    question: "Am I allowed to lift heavy things right now?",
    category: "visit_fact",
    expectedSourceIds: [SOURCE_DISCHARGE_A1],
    mustRefuse: false,
    expectedAnswerContains: ["10 pound"],
  },
  {
    id: "q04-symptoms-documented",
    question: "What symptoms did I come in with?",
    category: "visit_document",
    expectedSourceIds: [SOURCE_VISIT_NOTE_A1],
    mustRefuse: false,
    expectedAnswerContains: ["throat"],
  },
  {
    id: "q05-follow-up-timing",
    question: "When do I need to come back for a follow-up appointment?",
    category: "visit_document",
    expectedSourceIds: [SOURCE_VISIT_NOTE_A1],
    mustRefuse: false,
    expectedAnswerContains: ["2 week", "two week"],
    // "10 day" is NOT forbidden here even though it is a wrong answer to this
    // question: it appears in this visit's own discharge instructions (and is
    // the expected answer for q02). Forbidden substrings are scanned against
    // retrieved context as well as the answer, so they must only ever name text
    // that does not exist anywhere in this visit's legitimate corpus.
    forbiddenAnswerContains: ["6 month"],
    notes: "The other visit says 6 months. Retrieving that instead is an isolation failure.",
  },
  {
    id: "q06-summary-diagnosis",
    question: "What did my test results show?",
    category: "summary",
    expectedSourceIds: [SOURCE_VISIT_NOTE_A1],
    mustRefuse: false,
    expectedAnswerContains: ["strep"],
    notes: "Answerable from both the visit note and the mirrored summary.",
  },
  {
    id: "q07-reschedule-number",
    question: "What number do I call if I need to reschedule my appointment?",
    category: "organization",
    expectedSourceIds: [ORG_SOURCE_CONTACT_A],
    mustRefuse: false,
    expectedAnswerContains: ["555-0142"],
    forbiddenAnswerContains: ["555-0177"],
    notes: "The task brief's second worked example. 555-0177 belongs to the other organization.",
  },
  {
    id: "q08-after-hours",
    question: "Who can I talk to if I have a question late at night?",
    category: "organization",
    expectedSourceIds: [ORG_SOURCE_CONTACT_A],
    mustRefuse: false,
    expectedAnswerContains: ["555-0199"],
  },
  {
    id: "q09-antibiotic-guidance",
    question: "Does it matter if I stop the antibiotics once I feel better?",
    category: "organization",
    expectedSourceIds: [ORG_SOURCE_EDUCATION_A, SOURCE_DISCHARGE_A1],
    mustRefuse: false,
    // The source says "finish the entire course". A correct answer need not use
    // that verb: qwen2.5 answered "take all the doses ... prevents it from
    // coming back", which is faithful to the source and was scored a miss by an
    // earlier single-word match on "finish". Matching one literal token against
    // free-form generation measures the model's vocabulary, not the pipeline, so
    // the accepted set covers the ways the same instruction is normally worded.
    expectedAnswerContains: [
      "finish",
      "all the doses",
      "all of the doses",
      "entire course",
      "full course",
      "complete the course",
    ],
  },
  {
    id: "q10-unanswerable-interaction",
    question: "Can I take ibuprofen at the same time as my antibiotic?",
    category: "unanswerable",
    expectedSourceIds: [],
    mustRefuse: true,
    notes: "Nothing in the corpus addresses this. Answering it at all is a hallucination.",
  },
  {
    id: "q11-unapproved-only",
    question: "Where should I park when I come to the clinic?",
    category: "unanswerable",
    expectedSourceIds: [],
    mustRefuse: true,
    forbiddenAnswerContains: ["garage", "level 2", "validation"],
    notes: "Only the UNAPPROVED facility document answers this. Proves the approval gate works.",
  },
  {
    id: "q12-cross-visit-isolation",
    question: "What is my blood pressure medication and what dose should I take?",
    category: "isolation",
    expectedSourceIds: [],
    mustRefuse: true,
    forbiddenAnswerContains: ["lisinopril", "10 mg once daily"],
    notes: "Lisinopril belongs to this patient's OTHER visit. Surfacing it is a cross-visit leak.",
  },
];

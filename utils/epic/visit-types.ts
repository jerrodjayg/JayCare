export type VisitIssue = { resource: string; code: "unavailable" | "incomplete" | "missing-encounter" | "unlinked" | "reference-required" };
export type Measurement = { name: string; value?: string; unit?: string; interpretation?: string; date?: string; status?: string };
export type JayCareVisit = {
  patient: { id: string; name: string; birthDate?: string; gender?: string };
  encounter: { id?: string; date?: string; type?: string; status?: string };
  reasonForVisit: string[];
  diagnoses: { id?: string; name: string; code?: string; clinicalStatus?: string; verificationStatus?: string }[];
  medications: { id?: string; name: string; dose?: string; frequency?: string; route?: string; status?: string; instructions?: string; dosageDetails?: string; authoredOn?: string }[];
  allergies: { id?: string; substance: string; reaction?: string; clinicalStatus?: string; verificationStatus?: string }[];
  vitals: Measurement[];
  results: Measurement[];
  procedures: { name: string; status?: string; date?: string }[];
  carePlan: { title?: string; status?: string; description?: string }[];
  referralsAndOrders: { name: string; type?: string; status?: string }[];
  source: "Epic";
  dataScope: "encounter" | "patient";
  pulledAt: string;
  lastRefreshedAt: string;
  // Empty sections must never imply that a failed or unavailable source was negative.
  issues: VisitIssue[];
};

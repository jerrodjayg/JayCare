import type { JayCareVisit, Measurement, VisitIssue } from "./visit-types.ts";

export type FhirResource = Record<string, unknown>;
// Property order is transport detail. Preserve all array ordering and scalar values.
export function stableJson(input: unknown) {
  return JSON.stringify(input, (_, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
}
export const obj = (v: unknown): FhirResource => v && typeof v === "object" && !Array.isArray(v) ? v as FhirResource : {};
export const list = (v: unknown): FhirResource[] => Array.isArray(v) ? v.map(obj) : [];
export const str = (v: unknown): string | undefined => typeof v === "string" && v.length ? v : undefined;
const join = (v: (string | undefined)[]) => v.filter(x => x !== undefined && x !== "").join("; ") || undefined;
export function concept(v: unknown): string | undefined {
  const c = obj(v);
  return str(c.text) ?? join(list(c.coding).map(x => str(x.display) ?? str(x.code)));
}
function quantity(v: unknown): string | undefined {
  const q = obj(v);
  if (q.value === undefined) return undefined;
  return `${str(q.comparator) ?? ""}${q.value} ${str(q.unit) ?? str(q.code) ?? ""}`.trim();
}
function range(v: unknown): string | undefined {
  const r = obj(v);
  return join([quantity(r.low) && `low: ${quantity(r.low)}`, quantity(r.high) && `high: ${quantity(r.high)}`]);
}
function period(v: unknown): string | undefined {
  const p = obj(v);
  return p.end ? `${str(p.start) ?? ""} / ${str(p.end)}` : str(p.start);
}
function date(r: FhirResource) {
  return str(r.effectiveDateTime) ?? period(r.effectivePeriod) ?? str(r.issued);
}
function value(r: FhirResource): Pick<Measurement, "value" | "unit"> {
  const q = obj(r.valueQuantity);
  if (q.value !== undefined) return { value: `${str(q.comparator) ?? ""}${q.value}`, unit: str(q.unit) ?? str(q.code) };
  for (const key of ["valueString", "valueBoolean", "valueInteger", "valueDateTime", "valueTime"]) {
    if (r[key] !== undefined) return { value: String(r[key]) };
  }
  return { value: concept(r.valueCodeableConcept) ?? range(r.valueRange) ??
    (r.valueRatio ? `${quantity(obj(r.valueRatio).numerator) ?? "?"} / ${quantity(obj(r.valueRatio).denominator) ?? "?"}` : undefined) ??
    period(r.valuePeriod) ?? (r.valueSampledData ? stableJson(r.valueSampledData) : undefined) ??
    (r.dataAbsentReason ? `dataAbsentReason: ${concept(r.dataAbsentReason) ?? "unspecified"}` : undefined) };
}
function measurements(r: FhirResource): Measurement[] {
  const parent = { name: concept(r.code) ?? "Not provided", ...value(r), date: date(r), status: str(r.status),
    interpretation: join(list(r.interpretation).map(concept)) };
  const components = list(r.component).map(c => ({ name: concept(c.code) ?? "Not provided", ...value(c),
    date: date(r), status: str(r.status), interpretation: join(list(c.interpretation).map(concept)) ?? parent.interpretation }));
  return parent.value !== undefined || !components.length ? [parent, ...components] : components;
}
export type VisitResources = {
  patient: FhirResource; encounter?: FhirResource; reasons: FhirResource[]; diagnoses: FhirResource[];
  medications: FhirResource[]; allergies: FhirResource[]; vitals: FhirResource[]; reports: FhirResource[];
  resultObservations: FhirResource[]; procedures: FhirResource[]; plans: FhirResource[]; orders: FhirResource[];
};
export function normalizeVisit(data: VisitResources, now: string, pulledAt = now, issues: VisitIssue[] = []): JayCareVisit {
  const p = data.patient, e = data.encounter ?? {};
  const names = list(p.name);
  const n = names.find(x => x.use === "official") ?? names.find(x => x.use === "usual") ?? names[0] ?? {};
  return {
    patient: { id: str(p.id) ?? "", name: str(n.text) ??
      ([...(Array.isArray(n.given) ? n.given.filter(x => typeof x === "string") : []), str(n.family)].filter(Boolean).join(" ") || "Not provided"),
    birthDate: str(p.birthDate), gender: str(p.gender) },
    encounter: { id: str(e.id), date: period(e.period), type: join(list(e.type).map(concept)), status: str(e.status) },
    reasonForVisit: [...new Set([...list(e.reasonCode).map(concept), ...data.reasons.map(r => concept(r.code))].filter((x): x is string => !!x))],
    diagnoses: data.diagnoses.map(r => ({ id: str(r.id), name: concept(r.code) ?? "Not provided", code: join(list(obj(r.code).coding).map(c => str(c.code))),
      clinicalStatus: concept(r.clinicalStatus), verificationStatus: concept(r.verificationStatus) })),
    medications: data.medications.flatMap(r => {
      const ref = obj(r.medicationReference);
      const contained = list(r.contained).find(c => `#${c.id}` === ref.reference);
      const name = concept(r.medicationCodeableConcept) ?? concept(contained?.code) ?? str(ref.display) ?? "Not provided";
      const dosages = list(r.dosageInstruction);
      return (dosages.length ? dosages : [{}]).map(d => ({ id: str(r.id), name, status: str(r.status), instructions: str(d.text),
        // Preserve PRN qualifiers, infusion rates, sequencing and bounds alongside display fields.
        dosageDetails: Object.keys(d).length ? stableJson(d) : undefined, authoredOn: str(r.authoredOn),
        dose: join(list(d.doseAndRate).map(x => quantity(x.doseQuantity) ?? range(x.doseRange))),
        // Keep structured timing losslessly when Epic supplies no display. Never infer BID/QD etc.
        frequency: concept(obj(d.timing).code) ?? (d.timing ? stableJson(d.timing) : undefined),
        route: concept(d.route) }));
    }),
    allergies: data.allergies.map(r => ({ id: str(r.id), substance: concept(r.code) ?? "Not provided",
      reaction: join(list(r.reaction).flatMap(x => [...list(x.manifestation).map(concept), str(x.description)])),
      clinicalStatus: concept(r.clinicalStatus), verificationStatus: concept(r.verificationStatus) })),
    vitals: data.vitals.flatMap(measurements),
    results: [...data.reports.map(r => ({ name: concept(r.code) ?? "Not provided", value: str(r.conclusion),
      interpretation: join(list(r.conclusionCode).map(concept)), date: date(r), status: str(r.status) })), ...data.resultObservations.flatMap(measurements)],
    procedures: data.procedures.map(r => ({ name: concept(r.code) ?? "Not provided", status: str(r.status),
      date: str(r.performedDateTime) ?? period(r.performedPeriod) ?? str(r.performedString) })),
    carePlan: data.plans.map(r => ({ title: str(r.title), status: str(r.status), description: str(r.description) })),
    referralsAndOrders: data.orders.map(r => ({ name: concept(r.code) ?? "Not provided", type: join(list(r.category).map(concept)), status: str(r.status) })),
    source: "Epic", dataScope: data.encounter ? "encounter" : "patient", pulledAt, lastRefreshedAt: now, issues,
  };
}

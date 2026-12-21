import type { JayCareVisit } from "../epic/visit-types.ts";

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const metadata = new Set(["id", "identifier", "reference", "contained", "subject", "patient", "performer", "author", "telecom", "address", "meta"]);

/** Best-effort minimization, never a de-identification boundary. Unknown names,
 * addresses and indirect identifiers can remain; the egress policy is mandatory. */
export function clinicalMinimizer(visit: JayCareVisit) {
  const known = [visit.patient.name === "Not provided" ? undefined : visit.patient.name,
    visit.patient.birthDate]
    .filter((value): value is string => !!value && value.length >= 3).sort((a, b) => b.length - a.length);
  const patterns = known.map(value => new RegExp(`(?<![\\p{L}\\p{N}])${escape(value).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "giu"));
  function text(value: string): string {
    for (const pattern of patterns) value = value.replace(pattern, "[identifier removed]");
    return value
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email removed]")
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[identifier removed]")
      .replace(/(?<!\d)(?:\+1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/g, "[phone removed]")
      .replace(/\b(?:MRN|medical record number|patient ID|DOB|date of birth)\s*[:#=]?\s*[A-Z0-9][A-Z0-9/.-]*/gi, "[identifier removed]")
      .replace(/\b(?:Patient|Encounter|MedicationRequest|Condition|AllergyIntolerance)\/[A-Za-z0-9.-]+/g, "[reference removed]")
      .replace(/https?:\/\/[^\s"<>]+/gi, "[link removed]");
  }
  function clean(value: unknown): unknown {
    if (typeof value === "string") {
      // Normalization stores FHIR dosage/timing objects as JSON strings. Remove
      // nonclinical metadata before scanning each retained string leaf.
      if (/^\s*[\[{]/.test(value)) {
        let parsed: unknown;
        try { parsed = JSON.parse(value); } catch { return text(value); }
        return JSON.stringify(clean(parsed));
      }
      return text(value);
    }
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === "object") {
      // An unknown extension may change the meaning of a dose. Never silently
      // discard that evidence or forward its opaque metadata to the model.
      if (Object.entries(value).some(([key, item]) => ["extension", "modifierExtension"].includes(key) &&
        (!Array.isArray(item) || item.length > 0))) throw new Error("Clinical extensions require review before generation.");
      return Object.fromEntries(Object.entries(value)
        .filter(([key]) => !metadata.has(key)).map(([key, item]) => [key, clean(item)]));
    }
    return value;
  }
  return <T>(value: T): T => clean(value) as T;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Workspace from "@/components/summary/Workspace";
import type { JayCareVisit } from "@/utils/epic/visit-types";
import type { Summary } from "@/utils/artifacts/summary";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Summary workspace preview — JayCare",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SummaryPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  const visit: JayCareVisit = {
    patient: { id: "synthetic-preview-patient", name: "Alex Morgan (Demo)", birthDate: "1972-01-14" },
    encounter: { id: "synthetic-preview-encounter", date: "2026-11-23", status: "finished" },
    reasonForVisit: ["Routine 6-month follow-up for blood pressure, diabetes and cholesterol."],
    diagnoses: [
      { code: "I10", name: "Essential hypertension" },
      { code: "E11.9", name: "Type 2 diabetes without complications" },
      { code: "E78.5", name: "Hyperlipidemia" },
    ],
    medications: [
      { name: "Lisinopril", dose: "10 mg", frequency: "twice daily", status: "active", instructions: "Take by mouth as documented in the visit plan." },
      { name: "Metformin", dose: "1000 mg", frequency: "twice daily", status: "active" },
      { name: "Atorvastatin", dose: "20 mg", frequency: "nightly", status: "active" },
    ],
    vitals: [
      { name: "Blood pressure", value: "148/92", unit: "mmHg" },
      { name: "Pulse", value: "78", unit: "bpm" },
      { name: "Temperature", value: "98.2", unit: "°F" },
      { name: "Weight", value: "181", unit: "lb" },
    ],
    carePlan: [
      { title: "Follow-up instructions", description: "Check blood pressure three mornings each week and record the readings. Return in six weeks for a blood pressure recheck." },
      { title: "When to contact the clinic", description: "Call the clinic if you feel dizzy when standing or develop a persistent dry cough." },
    ],
    results: [], allergies: [], procedures: [], referralsAndOrders: [],
    source: "Epic", dataScope: "encounter",
    pulledAt: "2026-11-23T14:30:00Z", lastRefreshedAt: "2026-11-23T14:30:00Z",
    issues: [{ resource: "DiagnosticReport", code: "unavailable" }],
  };
  const summary: Summary = [
    { title: "What happened today", text: "You came in for a regular follow-up for blood pressure, diabetes and cholesterol. Your blood pressure was 148/92, your pulse was 78, and your weight was 181 lb.", sources: ["reasonForVisit", "vitals"] },
    { title: "Diagnosis", text: "Your visit information lists high blood pressure, type 2 diabetes without complications, and high cholesterol.", sources: ["diagnoses"] },
    { title: "Medications", text: "Lisinopril: 10 mg twice daily.\n\nMetformin: 1000 mg twice daily.\n\nAtorvastatin: 20 mg nightly.\n\nThe imported information does not establish whether these doses changed today.", sources: ["medications"] },
    { title: "Test Results", text: "Test results were not available in this import. This does not tell us whether testing is pending or whether results exist elsewhere.", sources: [] },
    { title: "What to do next", text: "Check your blood pressure three mornings each week and write down the readings. Return in six weeks for a blood pressure recheck.", sources: ["carePlan"] },
    { title: "Call us if", text: "Call the clinic if you feel dizzy when standing or develop a persistent dry cough, as recorded in your visit plan.", sources: ["carePlan"] },
  ];
  return <Workspace id="synthetic-preview" visit={visit} initialSummary={summary} initialRevision={0} initialApprovedAt={null} previewMode />;
}

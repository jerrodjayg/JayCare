"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { JayCareVisit } from "@/utils/epic/visit-types";
import { sectionNames, type Summary } from "@/utils/artifacts/summary";
import { generateSummary, saveSummary } from "@/app/provider/artifacts/[artifactId]/actions";
import styles from "./workspace.module.css";

const sectionIcons = ["help", "clipboard", "medication", "calendar", "next", "warning"] as const;
const iconSizes = {
  help: [14.9333, 14.9333], clipboard: [12.2667, 14.9333], medication: [6, 14],
  calendar: [13.6, 14.9333], next: [14.9333, 14.9333], warning: [15.5307, 13.6685],
  check: [18.5, 13.5], download: [16, 16], share: [13.6, 14.9333],
} as const;
function Icon({ name }: { name: keyof typeof iconSizes }) {
  const [width, height] = iconSizes[name];
  return <span className={styles.icon} aria-hidden="true"><Image src={`/summary/${name}.svg`} alt="" width={width} height={height} className={name === "medication" ? styles.medicationIcon : undefined} /></span>;
}

export default function Workspace({ id, visit, initialSummary, initialRevision, initialApprovedAt, previewMode = false }: {
  id: string; visit: JayCareVisit; initialSummary: Summary | null; initialRevision: number; initialApprovedAt: string | null; previewMode?: boolean;
}) {
  const [summary, setSummary] = useState<Summary>(initialSummary ?? sectionNames.map(title => ({ title, text: "", sources: [] })));
  const [revision, setRevision] = useState(initialRevision);
  const [approved, setApproved] = useState(!!initialApprovedAt);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  useEffect(() => {
    if (!expanded) return;
    preview.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [expanded]);
  async function generate(section?: number) {
    if (summary.some(s => s.text) && !window.confirm(section === undefined ? "Replace the draft with a new generation?" : "Replace the selected section?")) return;
    setPending(true); setMessage("Generating from the saved import…");
    try {
      const result = previewMode ? { summary: initialSummary ?? undefined, error: undefined } : await generateSummary(id, section);
      if (result.error || !result.summary) { setMessage(result.error ?? "Generation failed."); return; }
      const generated = result.summary;
      setSummary(current => section === undefined ? generated : current.map((s, i) => i === section ? generated[i] : s));
      setDirty(true); setApproved(false); setMessage(previewMode ? "Preview: sample content restored. No AI request was made." : "Draft generated. Review each section against the imported evidence before approving.");
    } catch { setMessage("Generation failed. Your edits are unchanged."); }
    finally { setPending(false); }
  }
  async function save(approve: boolean) {
    setPending(true); setMessage("");
    try {
      const result = previewMode ? { revision: revision + 1, approved: approve, error: undefined } : await saveSummary(id, revision, summary, approve);
      if (result.error || result.revision === undefined) { setMessage(result.error ?? "Save failed."); return; }
      setRevision(result.revision); setApproved(!!result.approved); setDirty(false);
      setMessage(previewMode ? "Preview only: state updated for this session. Nothing was saved or sent." : approve ? "Summary approved. Nothing has been sent to the patient." : "Draft saved.");
    } catch { setMessage("Save failed. Your edits remain on this screen."); }
    finally { setPending(false); }
  }
  const date = visit.encounter.date?.slice(0, 10) ?? "Not provided";
  const empty = <p className={styles.empty}>None imported</p>;
  const cards: { title: string; field: string; content: React.ReactNode; hasData: boolean }[] = [
    { title: "Reason for Visit", field: "reasonForVisit", hasData: !!visit.reasonForVisit.length, content: visit.reasonForVisit.map((r,i) => <p key={i}>{r}</p>) },
    { title: "Diagnosis", field: "diagnoses", hasData: !!visit.diagnoses.length, content: visit.diagnoses.map((d,i) => <div className={styles.diagnosis} key={i}><span>{d.code ?? "No code imported"}</span><span>{d.name}</span><span>Clinical status: {d.clinicalStatus ?? "Not provided"}; verification: {d.verificationStatus ?? "Not provided"}</span></div>) },
    { title: "Medications & Changes", field: "medications", hasData: !!visit.medications.length, content: <div className={styles.tableWrap}><table><thead><tr><th>Status</th><th>Medication</th><th>Dose / Instructions</th></tr></thead><tbody>{visit.medications.map((m,i) => <tr key={i}><td>{m.status ?? "Not provided"}</td><td>{m.name}</td><td>{[m.dose,m.frequency,m.route,m.instructions,m.dosageDetails].filter(Boolean).join(" · ") || "Not provided"}</td></tr>)}</tbody></table></div> },
    { title: "Vital Signs", field: "vitals", hasData: !!visit.vitals.length, content: <div className={styles.vitals}>{visit.vitals.map((v,i) => <div key={i}><span>{v.name}</span><strong>{v.value ?? "Not provided"}</strong><span>{v.unit}</span></div>)}</div> },
    { title: "Test Results", field: "results", hasData: !!visit.results.length, content: visit.results.map((r,i) => <p key={i}>{r.name}: {[r.value,r.unit,r.interpretation,r.status].filter(Boolean).join(" · ") || "Value not imported"}</p>) },
    { title: "Care Plan", field: "carePlan", hasData: !!visit.carePlan.length, content: visit.carePlan.map((p,i) => <p key={i}>{[p.title,p.description,p.status].filter(Boolean).join(" · ")}</p>) },
    { title: "Allergies", field: "allergies", hasData: !!visit.allergies.length, content: visit.allergies.map((a,i) => <p key={i}>{a.substance}{a.reaction && ` · ${a.reaction}`} · Clinical status: {a.clinicalStatus ?? "Not provided"}; verification: {a.verificationStatus ?? "Not provided"}</p>) },
    { title: "Procedures", field: "procedures", hasData: !!visit.procedures.length, content: visit.procedures.map((p,i) => <p key={i}>{[p.name,p.status,p.date].filter(Boolean).join(" · ")}</p>) },
    { title: "Referrals & Orders", field: "referralsAndOrders", hasData: !!visit.referralsAndOrders.length, content: visit.referralsAndOrders.map((o,i) => <p key={i}>{[o.name,o.type,o.status].filter(Boolean).join(" · ")}</p>) },
  ];
  const hasText = summary.some(s => s.text.trim());
  return <div className={styles.workspace}>
    <header className={styles.header}><Link href="/provider/dashboard"><Image src="/jaycare-logo.png" alt="JayCare" width={152} height={52} style={{ objectFit: "contain" }} /></Link><div className={styles.account}><span className={styles.avatar}>JC</span><div>Provider workspace<small>Private imported visit</small></div></div></header>
    <main className={styles.main}>
      {previewMode && <p role="note" className={styles.reviewNote}><strong>Development preview · synthetic patient.</strong> Editing, save, approval and regeneration are simulated in memory. Refresh resets the preview.</p>}
      <div className={styles.banner}><p><strong>{approved ? "Approved:" : "Draft:"}</strong> {approved ? "Reviewed and saved. Nothing has been sent." : "Not visible to the patient. Review before approval."}{dirty && " Unsaved changes."}</p><div className={styles.actions}><button disabled={pending || !hasText} onClick={() => save(false)}>Save Draft</button><button className={styles.primary} disabled={pending || summary.some(s => !s.text.trim())} onClick={() => save(true)}><Icon name="check" />Approve Summary</button></div></div>
      <p className={styles.message} role="status" aria-live="polite">{message}</p>
      <div className={styles.columns}>
        <section className={styles.importPanel} aria-label="Imported visit evidence">
          <div className={styles.patient}><Link href="/provider/artifacts" onClick={e => { if (dirty && !window.confirm("Leave with unsaved edits?")) e.preventDefault(); }}>← Back to imported visits</Link><div className={styles.identity}><span className={styles.patientAvatar}>{visit.patient.name.split(" ").map(n => n[0]).slice(0,2).join("")}</span><div><h1>{visit.patient.name}</h1><p>DOB: {visit.patient.birthDate ?? "Not provided"}</p></div></div><strong>Visit Date: {date}</strong><small>Epic import · {visit.lastRefreshedAt}</small></div>
          <div className={styles.importHeading}><h2>Imported Visit Information</h2>{visit.issues.length > 0 && <span className={styles.warning}>Import incomplete</span>}</div>
          {visit.issues.length > 0 && <details className={styles.issues}><summary>View {visit.issues.length} import warnings</summary><ul>{visit.issues.map((issue,i) => <li key={i}>{issue.resource}: {issue.code}</li>)}</ul><p>Missing information does not establish a negative clinical finding.</p></details>}
          <div className={styles.cards}>{cards.map(card => <section id={`evidence-${card.field}`} className={styles.card} key={card.field}><div className={styles.cardHeading}><h3>{card.title}</h3><span className={card.hasData ? styles.imported : styles.emptyBadge}>{card.hasData ? "● Imported" : "None imported"}</span></div>{card.hasData ? card.content : empty}</section>)}</div>
        </section>
        <section className={styles.summaryColumn} aria-label="Summary review">
          <div className={styles.tools}><button disabled={pending} onClick={() => generate(hasText ? selected : undefined)}>{hasText ? "Regenerate Section" : "Generate Summary"}</button><button onClick={() => setExpanded(!expanded)}>{expanded ? "Exit Full Screen" : "↗ Full Screen"}</button></div>
          <div ref={preview} tabIndex={-1} className={`${styles.preview} ${expanded ? styles.expanded : ""}`}>
            {expanded && <button className={styles.close} onClick={() => setExpanded(false)}>Close preview · Esc</button>}
            <div className={styles.summaryHeader}><h2>Patient Summary</h2><p>{visit.patient.name}<span>{date}</span></p></div>
            <div className={styles.summaryBody}>
              <p className={styles.reviewNote}>AI draft requires provider review. Source links identify input categories; they do not verify each claim.</p>
              {summary.map((section,i) => <section key={section.title} className={`${styles.summarySection} ${i === 2 ? styles.medication : ""} ${i === 5 ? styles.caution : ""}`}><button type="button" className={styles.sectionHeading} aria-pressed={selected === i} aria-label={`Select ${section.title} for regeneration`} onClick={() => setSelected(i)}><Icon name={sectionIcons[i]} /><span>{section.title}</span></button><textarea id={`summary-${i}`} aria-label={section.title} disabled={pending} value={section.text} placeholder="Generate a draft or enter documented information…" rows={Math.max(3, Math.ceil(section.text.length / 75))} onChange={e => { setSummary(current => current.map((s,index) => index === i ? { ...s, text: e.target.value, sources: [] } : s)); setDirty(true); setApproved(false); }} />{section.sources.length > 0 && <div className={styles.sources}>Imported evidence: {section.sources.map(source => <a key={source} href={`#evidence-${source}`} onClick={() => setExpanded(false)}>{cards.find(c => c.field === source)?.title ?? source}</a>)}</div>}</section>)}
            </div>
            <footer className={styles.summaryFooter}><button disabled><Icon name="download" />Download PDF</button><button className={styles.primary} disabled><Icon name="share" />Share</button><small>Download and patient sharing are coming later. Approval does not send this summary.</small></footer>
          </div>
        </section>
      </div>
    </main>
  </div>;
}

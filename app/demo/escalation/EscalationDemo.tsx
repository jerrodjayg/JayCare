"use client";

import { useState } from "react";
import Image from "next/image";
import {
  prompts,
  requestFollowUp,
  scenario,
  summary,
  type MockInbox,
  type PromptId,
} from "./scenarios";
import styles from "./demo.module.css";

function Inbox({ inbox }: { inbox: MockInbox }) {
  return (
    <section className={styles.panel} aria-labelledby="inbox-title">
      <div className={styles.panelHeader}>
        <h2 id="inbox-title" className="h-md">
          Mock staff inbox
        </h2>
        <span className={styles.count} aria-label={`${inbox.length} requests`}>
          {inbox.length}
        </span>
      </div>
      {inbox.length === 0 ? (
        <div className={styles.empty}>
          <svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true">
            <rect width="56" height="56" rx="18" fill="var(--surface-card)" />
            <g stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
              <path d="M14 30l5-12h18l5 12v8H14z" />
              <path d="M14 30h9l2 3h6l2-3h9M23 24h10" />
            </g>
          </svg>
          <h3>No follow-ups yet</h3>
          <p>Try the medication question, then add a follow-up to see it here.</p>
        </div>
      ) : (
        <ul className={styles.items}>
          {inbox.map((id) => {
            const { question, reason, decision } = scenario(id);
            return (
              <li key={id}>
                <strong>{reason}</strong>
                <p>{question}</p>
                {"evidence" in decision && decision.evidence.references.length > 0 && (
                  <small>
                    Check summary {decision.evidence.references.length === 1 ? "line" : "lines"}{" "}
                    {decision.evidence.references.map((r) => r.line).join(", ")}
                  </small>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className={styles.footnote}>
        Only visible in this tab. Nothing is sent to a clinic. Reloading clears the inbox.
      </p>
    </section>
  );
}

export function EscalationDemo() {
  const [current, select] = useState<PromptId>("return");
  const [inbox, setInbox] = useState<MockInbox>([]);
  const { question, decision, reason } = scenario(current);
  const added = inbox.includes(current);
  const urgent = decision.route === "urgent";

  return (
    <>
      <div className={styles.heading}>
        <div>
          <h1 className="h-lg">After the visit</h1>
          <p>Try a patient question and see what reaches the care team.</p>
        </div>
        <button
          type="button"
          className={styles.reset}
          onClick={() => {
            setInbox([]);
            select("return");
          }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M3 3v5h5M3 8a7 7 0 1 1 0 5" />
          </svg>
          Reset demo
        </button>
      </div>
      <div className={styles.layout}>
        <section className={styles.panel} aria-labelledby="patient-title">
          <div className={styles.panelHeader}>
            <h2 id="patient-title" className="h-md">
              Patient questions
            </h2>
            <span className={styles.visit}>Knee pain visit</span>
          </div>
          <div className={styles.controls} role="group" aria-label="Choose a sample question">
            {prompts.map((prompt) => (
              <button
                type="button"
                key={prompt.id}
                aria-pressed={prompt.id === current}
                onClick={() => select(prompt.id)}
              >
                {prompt.label}
              </button>
            ))}
          </div>
          <div className={styles.thread} aria-live="polite" aria-atomic="true">
            <div className={styles.question}>{question}</div>
            <div className={styles.reply}>
              <Image
                src="/jaycare-avatar-mark.png"
                width={36}
                height={36}
                alt="JayCare"
                unoptimized
              />
              <div
                className={urgent ? styles.urgent : styles.bubble}
                role={urgent ? "alert" : undefined}
              >
                <strong>
                  {urgent
                    ? "Get emergency help now"
                    : decision.route === "answer"
                      ? "From your visit summary"
                      : decision.route === "clarify"
                        ? "One more detail"
                        : decision.route === "routine_follow_up"
                          ? "Appointment request"
                          : reason}
                </strong>
                <p>{decision.message}</p>
                {decision.route === "answer" && (
                  <small>
                    Approved summary ·{" "}
                    {decision.evidence.references.length === 1 ? "Line" : "Lines"}{" "}
                    {decision.evidence.references.map((r) => r.line).join(", ")}
                  </small>
                )}
                {decision.route === "clarify" && (
                  <div className={styles.options}>
                    <button type="button" onClick={() => select("return")}>
                      My follow-up
                    </button>
                    <button type="button" onClick={() => select("date")}>
                      My X-ray
                    </button>
                  </div>
                )}
                {reason && (
                  <button
                    type="button"
                    className={styles.request}
                    disabled={added}
                    onClick={() => setInbox((previous) => requestFollowUp(previous, current))}
                  >
                    {added ? "Already in mock inbox" : "Add to mock inbox"}
                  </button>
                )}
              </div>
            </div>
          </div>
          <p className={styles.footnote}>
            This demo is not monitored. For emergencies, call your local emergency number.
          </p>
        </section>
        <aside className={styles.side}>
          <Inbox inbox={inbox} />
          <details className={styles.source}>
            <summary>View synthetic summary</summary>
            <p>Approved example · Revision {summary.revision}</p>
            <ol>
              {summary.lines.map((line, i) => (
                <li
                  key={line}
                  className={
                    "evidence" in decision &&
                    decision.evidence.references.some((r) => r.line === i + 1)
                      ? styles.match
                      : undefined
                  }
                >
                  {line}
                </li>
              ))}
            </ol>
            <p>
              This example includes two different X-ray dates to test how JayCare handles a
              conflict.
            </p>
          </details>
        </aside>
      </div>
    </>
  );
}

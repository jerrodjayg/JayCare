"use client";

import { useState } from "react";
import Link from "next/link";
import { formatVisitDate, initials } from "@/utils/provider/presentation";
import type { ProviderVisitList, SummaryStatus } from "@/utils/provider/types";
import { StatusBadge } from "./StatusBadge";
import styles from "@/app/provider/provider.module.css";

const filters: { value: "all" | SummaryStatus; label: string }[] = [
  { value: "all", label: "All visits" },
  { value: "not_started", label: "No summary" },
  { value: "draft", label: "Draft saved" },
  { value: "sent", label: "Sent" },
];

export function VisitList({ visits, hasMore }: ProviderVisitList) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | SummaryStatus>("all");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = visits.filter(
    (visit) =>
      (status === "all" || visit.summaryStatus === status) &&
      `${visit.patientName} ${visit.title}`
        .toLocaleLowerCase()
        .includes(normalizedQuery),
  );
  const draftCount = visits.filter(
    (visit) => visit.summaryStatus === "draft",
  ).length;
  const noSummaryCount = visits.filter(
    (visit) => visit.summaryStatus === "not_started",
  ).length;

  return (
    <>
      <dl className={styles.stats}>
        <div>
          <dt>Recent visits</dt>
          <dd>
            <strong>{visits.length}</strong>
            <span>In this workspace list</span>
          </dd>
        </div>
        <div>
          <dt>Draft summaries</dt>
          <dd>
            <strong>{draftCount}</strong>
            <span>Saved and not yet sent</span>
          </dd>
        </div>
        <div>
          <dt>Without a summary</dt>
          <dd>
            <strong>{noSummaryCount}</strong>
            <span>Summary not started</span>
          </dd>
        </div>
      </dl>
      <section
        className={styles.visitPanel}
        aria-labelledby="visit-list-heading"
      >
        <div className={styles.listHeader}>
          <div>
            <h2 id="visit-list-heading">Patient visits</h2>
            <p>Open a visit to see its notes and summary.</p>
          </div>
          <div className={styles.searchField}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            <label htmlFor="visit-search" className={styles.visuallyHidden}>
              Search by patient or visit reason
            </label>
            <input
              id="visit-search"
              type="search"
              placeholder="Search patient or visit"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              maxLength={120}
            />
          </div>
        </div>
        <div
          className={styles.filters}
          role="group"
          aria-label="Filter by summary status"
        >
          {filters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              aria-pressed={status === filter.value}
              onClick={() => setStatus(filter.value)}
            >
              {filter.label}
              <span>
                {filter.value === "all"
                  ? visits.length
                  : visits.filter(
                      (visit) => visit.summaryStatus === filter.value,
                    ).length}
              </span>
            </button>
          ))}
        </div>
        {filtered.length > 0 ? (
          <div className={styles.tableWrap}>
            <table className={styles.visitTable}>
              <caption className={styles.visuallyHidden}>
                Visits in your selected organization, newest first
              </caption>
              <thead>
                <tr>
                  <th scope="col">Patient</th>
                  <th scope="col">Visit date</th>
                  <th scope="col">Visit reason</th>
                  <th scope="col">Summary</th>
                  <th scope="col">
                    <span className={styles.visuallyHidden}>Open visit</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((visit) => (
                  <tr key={visit.id}>
                    <td>
                      <div className={styles.patientCell}>
                        <span className={styles.avatar} aria-hidden="true">
                          {initials(visit.patientName)}
                        </span>
                        <span>{visit.patientName}</span>
                      </div>
                    </td>
                    <td data-label="Visit date">
                      <time dateTime={visit.visitDate}>
                        {formatVisitDate(visit.visitDate)}
                      </time>
                    </td>
                    <td data-label="Visit reason">{visit.title}</td>
                    <td data-label="Summary">
                      <StatusBadge status={visit.summaryStatus} />
                    </td>
                    <td>
                      <Link
                        href={`/provider/visits/${visit.id}`}
                        className={styles.openVisit}
                        aria-label={`Open visit for ${visit.patientName} on ${formatVisitDate(visit.visitDate)}`}
                        prefetch={false}
                      >
                        Open visit <span aria-hidden="true">↗</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.emptyList}>
            <h3>
              {visits.length === 0 ? "No visits yet" : "No matching visits"}
            </h3>
            <p>
              {visits.length === 0
                ? "Visits will appear here when they are added to your organization."
                : "Try a different patient name, visit reason, or summary status."}
            </p>
            {visits.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
        <p className={styles.listFooter} role="status">
          Showing {filtered.length} of {visits.length} recent visits.
          {hasMore && " This list contains the 100 most recent visits only."}
        </p>
      </section>
    </>
  );
}

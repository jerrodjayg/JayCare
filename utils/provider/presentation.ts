import type { SummaryStatus } from "./types.ts";

export const summaryStatusLabels: Record<SummaryStatus, string> = {
  not_started: "No summary",
  draft: "Draft saved",
  sent: "Sent",
};

export function getSummaryStatus(
  summary: { sent_at: string | null } | null,
): SummaryStatus {
  if (!summary) return "not_started";
  return summary.sent_at ? "sent" : "draft";
}

export function isProviderId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

// Dates stored as Postgres DATE must not move a day in the viewer's timezone.
export function formatVisitDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
}

export function sourceTypeLabel(value: string): string {
  switch (value) {
    case "visit_note":
      return "Visit note";
    case "discharge_instructions":
      return "Discharge instructions";
    default:
      return value.replace(/[_-]+/g, " ").trim();
  }
}

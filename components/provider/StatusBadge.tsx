import { summaryStatusLabels } from "@/utils/provider/presentation";
import type { SummaryStatus } from "@/utils/provider/types";
import styles from "@/app/provider/provider.module.css";

export function StatusBadge({ status }: { status: SummaryStatus }) {
  return (
    <span className={styles.badge} data-status={status}>
      <span aria-hidden="true" />
      {summaryStatusLabels[status]}
    </span>
  );
}

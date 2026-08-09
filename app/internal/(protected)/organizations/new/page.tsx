import { randomUUID } from "node:crypto";
import type { Metadata } from "next";

import { CreateOrganizationForm } from "@/components/internal/CreateOrganizationForm";
import { requireInternalAdmin } from "@/utils/supabase/dal";

import styles from "../../../internal.module.css";

export const metadata: Metadata = {
  title: "Create Organization | JayCare Internal",
};

export default async function NewOrganizationPage() {
  await requireInternalAdmin();

  return (
    <div className={styles.pageContent}>
      <header className={styles.pageHeader}>
        <h1>Create New Organization</h1>
        <p>Add a new healthcare organization to JayCare.</p>
      </header>
      <CreateOrganizationForm submissionId={randomUUID()} />
    </div>
  );
}

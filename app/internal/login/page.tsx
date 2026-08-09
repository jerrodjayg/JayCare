import type { Metadata } from "next";
import Image from "next/image";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { InternalLoginForm } from "@/components/internal/InternalLoginForm";
import { getUser } from "@/utils/supabase/dal";
import { createClient } from "@/utils/supabase/server";

import styles from "./login.module.css";

export const metadata: Metadata = {
  title: "Internal Admin Login | JayCare",
};

export default async function InternalLoginPage() {
  const user = await getUser();

  if (user) {
    const supabase = createClient(await cookies());
    const { data: isInternalAdmin } = await supabase.rpc("is_internal_admin");

    if (isInternalAdmin === true) {
      redirect("/internal/organizations/new");
    }
  }

  return (
    <div className={styles.page}>
      <main className={styles.card}>
        <Image
          className={styles.logo}
          src="/jaycare-logo-light.png"
          alt="JayCare"
          width={164}
          height={53}
          priority
        />
        <header className={styles.header}>
          <h1>Internal Admin Login</h1>
          <p>Sign in to manage JayCare.</p>
        </header>
        <InternalLoginForm />
      </main>
    </div>
  );
}


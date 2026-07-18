import type { Metadata } from "next";
import { signOutAction } from "@/app/auth/actions";
import { requireUser } from "@/utils/supabase/dal";

export const metadata: Metadata = {
  title: "Provider dashboard — JayCare",
};

// Authoritative, server-side auth check close to the data. If there is no valid
// session, requireUser() redirects to /login before anything renders.
export default async function ProviderDashboardPage() {
  const user = await requireUser();

  return (
    <main className="auth-wrap">
      <section className="auth-card">
        <h1 className="h-xl">Provider dashboard</h1>
        <p className="muted auth-sub">Signed in as {user.email}</p>
        <form action={signOutAction}>
          <button type="submit" className="btn btn-secondary">
            Log out
          </button>
        </form>
      </section>
    </main>
  );
}

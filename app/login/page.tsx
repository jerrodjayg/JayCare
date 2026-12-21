import type { Metadata } from "next";
import AuthForm from "@/components/auth/AuthForm";

export const metadata: Metadata = {
  title: "Log in — JayCare",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = (await searchParams).next === "epic" ? "epic" : undefined;
  return (
    <main className="auth-wrap">
      <section className="auth-card">
        <h1 className="h-xl">Log in</h1>
        <p className="muted auth-sub">Access your JayCare provider dashboard.</p>
        <AuthForm mode="login" next={next} />
      </section>
    </main>
  );
}

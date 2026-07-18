import type { Metadata } from "next";
import AuthForm from "@/components/auth/AuthForm";

export const metadata: Metadata = {
  title: "Create account — JayCare",
};

export default function CreateAccountPage() {
  return (
    <main className="auth-wrap">
      <section className="auth-card">
        <h1 className="h-xl">Create account</h1>
        <p className="muted auth-sub">Set up your JayCare provider account.</p>
        <AuthForm mode="signup" />
      </section>
    </main>
  );
}

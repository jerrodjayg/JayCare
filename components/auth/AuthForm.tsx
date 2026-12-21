"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  signInAction,
  signUpAction,
  type AuthState,
} from "@/app/auth/actions";

type AuthMode = "login" | "signup";

const COPY: Record<
  AuthMode,
  {
    submit: string;
    pending: string;
    altText: string;
    altHref: string;
    altLabel: string;
  }
> = {
  login: {
    submit: "Login",
    pending: "Logging in…",
    altText: "Don't have an account?",
    altHref: "/create-account",
    altLabel: "Create one",
  },
  signup: {
    submit: "Create Account",
    pending: "Creating account…",
    altText: "Already have an account?",
    altHref: "/login",
    altLabel: "Log in",
  },
};

/**
 * Presentational auth form. All authentication logic lives in the
 * `@/app/auth/actions` Server Actions so the UI can be swapped by the designer
 * without touching auth behavior.
 */
export default function AuthForm({ mode, next }: { mode: AuthMode; next?: "epic" }) {
  const action = mode === "signup" ? signUpAction : signInAction;
  const copy = COPY[mode];

  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    action,
    undefined,
  );

  return (
    <form action={formAction} className="auth-form">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="auth-field">
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </div>

      <div className="auth-field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          required
        />
      </div>

      {mode === "signup" && (
        <div className="auth-field">
          <label htmlFor="confirmPassword">Confirm Password</label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
          />
        </div>
      )}

      {state?.error && (
        <p className="auth-error" role="alert">
          {state.error}
        </p>
      )}
      {state?.message && (
        <p className="auth-note" role="status">
          {state.message}
        </p>
      )}

      <button
        type="submit"
        className="btn btn-primary btn-lg auth-submit"
        disabled={pending}
      >
        {pending ? copy.pending : copy.submit}
      </button>

      <p className="auth-alt">
        {copy.altText} <Link href={copy.altHref}>{copy.altLabel}</Link>
      </p>
    </form>
  );
}

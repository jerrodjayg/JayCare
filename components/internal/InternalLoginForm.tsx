"use client";

import { useActionState, useEffect, useRef, type FormEvent } from "react";

import {
  internalSignInAction,
  type InternalLoginState,
} from "@/app/internal/login/actions";

import styles from "@/app/internal/login/login.module.css";

export function InternalLoginForm() {
  const [state, formAction, pending] = useActionState<
    InternalLoginState | undefined,
    FormData
  >(internalSignInAction, undefined);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!pending) submittingRef.current = false;
  }, [pending, state]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (submittingRef.current) {
      event.preventDefault();
      return;
    }
    submittingRef.current = true;
  }

  return (
    <form action={formAction} className={styles.form} onSubmit={handleSubmit}>
      <fieldset className={styles.fieldset} disabled={pending}>
        <div className={styles.field}>
          <label htmlFor="internal-email">Email</label>
          <input
            id="internal-email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="internal-password">Password</label>
          <input
            id="internal-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
      </fieldset>

      {state?.error ? (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        className={`btn btn-primary btn-lg ${styles.submit}`}
        disabled={pending}
      >
        {pending ? "Signing In…" : "Sign In"}
      </button>
    </form>
  );
}


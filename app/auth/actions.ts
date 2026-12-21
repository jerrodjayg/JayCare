"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

/**
 * State returned by the auth Server Actions to the client form.
 * On success the action redirects (throws), so no state is returned.
 */
export type AuthState =
  | {
      error?: string;
      message?: string;
    }
  | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function readCredentials(formData: FormData) {
  // Trim the email but never the password — leading/trailing characters are valid.
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  return { email, password };
}

export async function signInAction(
  _prevState: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const { email, password } = readCredentials(formData);

  if (!email || !password) {
    return { error: "Enter your email and password." };
  }

  const supabase = createClient(await cookies());
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    // Surface Supabase's message (e.g. "Invalid login credentials") without
    // revealing whether the email exists.
    return { error: error.message };
  }

  redirect(formData.get("next") === "epic" ? "/ehr/resume" : "/provider/dashboard");
}

export async function signUpAction(
  _prevState: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const { email, password } = readCredentials(formData);
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!EMAIL_RE.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  const supabase = createClient(await cookies());
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    return { error: error.message };
  }

  // When "Confirm email" is enabled in Supabase, sign-up returns no session
  // until the user verifies their address, so we cannot log them in yet.
  if (!data.session) {
    return {
      message:
        "Account created. Check your email to confirm your address, then log in.",
    };
  }

  redirect("/provider/dashboard");
}

export async function signOutAction(): Promise<void> {
  const supabase = createClient(await cookies());
  await supabase.auth.signOut();
  redirect("/login");
}

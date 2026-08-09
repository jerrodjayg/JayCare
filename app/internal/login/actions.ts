"use server";

import { clearAuthCookiesAtScopes } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";

export type InternalLoginState = {
  error?: string;
};

const GENERIC_LOGIN_ERROR =
  "Unable to sign in. Check your credentials and try again.";
const ACCESS_DENIED_ERROR =
  "Access denied. This account does not have JayCare internal access.";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function clearCurrentSession(
  supabase: ReturnType<typeof createClient>,
  cookieStore: Awaited<ReturnType<typeof cookies>>,
): Promise<boolean> {
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (!error) return true;
  } catch {
    // Fall through to explicit cookie cleanup below.
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return false;

  try {
    const hostname = new URL(supabaseUrl).hostname.split(".")[0];
    await clearAuthCookiesAtScopes({
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value, options }) =>
          cookieStore.set(name, value, options),
        );
      },
      storageKey: `sb-${hostname}-auth-token`,
      scopes: [{ path: "/" }],
    });
    return true;
  } catch {
    return false;
  }
}

export async function internalSignInAction(
  _previousState: InternalLoginState | undefined,
  formData: FormData,
): Promise<InternalLoginState | undefined> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!EMAIL_PATTERN.test(email) || !password) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  try {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      return { error: GENERIC_LOGIN_ERROR };
    }

    const { data: isInternalAdmin, error: authorizationError } =
      await supabase.rpc("is_internal_admin");

    if (authorizationError || isInternalAdmin !== true) {
      const sessionCleared = await clearCurrentSession(supabase, cookieStore);
      return {
        error:
          sessionCleared && !authorizationError
            ? ACCESS_DENIED_ERROR
            : GENERIC_LOGIN_ERROR,
      };
    }
  } catch {
    await clearCurrentSession(supabase, cookieStore);
    return { error: GENERIC_LOGIN_ERROR };
  }

  redirect("/internal/organizations/new");
}

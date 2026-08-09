// Data Access Layer for auth.
//
// This module must only be imported from server-side code (Server Components,
// Server Actions, Route Handlers). We would normally guard that with the
// `server-only` package, but it is not a dependency of this project, so the
// boundary is enforced by convention: nothing here is a Client Component.
//
// Per the Next.js auth guidance, the authoritative session check belongs close
// to the data (here / in pages), not only in layouts (which do not re-render on
// every navigation) or the proxy (optimistic, cookie-only checks).

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";

/**
 * Returns the authenticated user, or null. `getUser()` revalidates the token
 * with the Supabase Auth server, so it is safe to trust (unlike `getSession()`,
 * which only reads the cookie). Memoized per-request with React `cache`.
 */
export const getUser = cache(async (): Promise<User | null> => {
  const supabase = createClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * Authoritative guard for protected pages: returns the user or redirects to
 * /login when there is no valid session.
 */
export const requireUser = cache(async (): Promise<User> => {
  const user = await getUser();
  if (!user) {
    redirect("/login");
  }
  return user;
});

/**
 * Authoritative guard for JayCare-owned internal surfaces. Authentication and
 * internal authorization are separate: the database helper derives the caller
 * from auth.uid() and returns only whether that UUID is in internal_admins.
 */
export const requireInternalAdmin = cache(async (): Promise<User> => {
  const user = await getUser();
  if (!user) {
    redirect("/internal/login");
  }
  const supabase = createClient(await cookies());
  const { data: isInternalAdmin, error } = await supabase.rpc(
    "is_internal_admin",
  );

  if (error || isInternalAdmin !== true) {
    redirect("/provider/dashboard");
  }

  return user;
});

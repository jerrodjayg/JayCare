// Signed-in Supabase client for the dev scripts.
//
// Uses the publishable key and a real email/password sign-in, exactly like the
// application does. Nothing here bypasses RLS, so if the scripts can retrieve a
// row then a real staff session could too — which is the point: the isolation
// results below are only meaningful if the client is not privileged.
//
// There is deliberately no service-role client anywhere in this repository.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const requireEnvironment = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Copy .env.example to .env.local and fill in the values ` +
        "from `supabase status` (local) or the Supabase dashboard.",
    );
  }
  return value;
};

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * These scripts print retrieved content and generated answers to stdout, and
 * sign in with fixture credentials that are committed to Git. Both are fine
 * against the synthetic local fixture and are a PHI disclosure against anything
 * else, so refuse to talk to a non-local Supabase instance at all.
 */
const requireLocalSupabase = (url: string): string => {
  if (!LOOPBACK_HOSTS.has(new URL(url).hostname)) {
    throw new Error(
      "The RAG dev scripts only run against a local Supabase instance. " +
        "They log retrieved content and use committed fixture credentials.",
    );
  }
  return url;
};

export const signInAs = async (
  email: string,
  password: string,
): Promise<SupabaseClient> => {
  const supabase = createClient(
    requireLocalSupabase(requireEnvironment("NEXT_PUBLIC_SUPABASE_URL")),
    requireEnvironment("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Neither the password nor the raw auth error, which can echo input.
    throw new Error(
      "Could not sign in with the fixture account. " +
        "Has `supabase db reset` been run to load supabase/seed.sql?",
    );
  }

  return supabase;
};

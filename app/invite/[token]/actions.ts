"use server";

import { clearAuthCookiesAtScopes } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";

import { getOrganizationInviteDetails } from "./data";
import { hashInviteToken, isValidRawInviteToken } from "./token";
import {
  type InviteFieldErrors,
  validateInviteForm,
} from "./validation";

export type InviteAcceptanceState = {
  status:
    | "idle"
    | "validation_error"
    | "confirmation_required"
    | "invalid_invite"
    | "error";
  message?: string;
  fieldErrors?: InviteFieldErrors;
};

const GENERIC_ERROR =
  "We could not complete your invitation. Check your information and try again.";
const INVALID_INVITE_ERROR =
  "This invitation is invalid, expired, or has already been used.";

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

export async function acceptOrganizationInvite(
  rawToken: string,
  _previousState: InviteAcceptanceState,
  formData: FormData,
): Promise<InviteAcceptanceState> {
  const validation = validateInviteForm(formData);
  if (!validation.data) {
    return {
      status: "validation_error",
      message: "Review the highlighted fields and try again.",
      fieldErrors: validation.fieldErrors,
    };
  }

  if (!isValidRawInviteToken(rawToken)) {
    return { status: "invalid_invite", message: INVALID_INVITE_ERROR };
  }

  const invite = await getOrganizationInviteDetails(rawToken);
  if (!invite) {
    return { status: "invalid_invite", message: INVALID_INVITE_ERROR };
  }

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  let hasAuthenticatedSession = false;

  try {
    const { data: signInData, error: signInError } =
      await supabase.auth.signInWithPassword({
        email: invite.recipientEmail,
        password: validation.data.password,
      });

    hasAuthenticatedSession = !signInError && Boolean(signInData.session);

    if (!hasAuthenticatedSession) {
      const { data: signUpData, error: signUpError } =
        await supabase.auth.signUp({
          email: invite.recipientEmail,
          password: validation.data.password,
        });

      if (signUpError) {
        return { status: "error", message: GENERIC_ERROR };
      }

      if (!signUpData.session) {
        return {
          status: "confirmation_required",
          message:
            "If this is a new account, check your email to confirm it. If you already have a JayCare account, return and use your existing password.",
        };
      }

      hasAuthenticatedSession = true;
    }

    if (!hasAuthenticatedSession) {
      return { status: "error", message: GENERIC_ERROR };
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (
      userError ||
      !user?.email ||
      user.email.trim().toLowerCase() !==
        invite.recipientEmail.trim().toLowerCase()
    ) {
      await clearCurrentSession(supabase, cookieStore);
      return { status: "error", message: GENERIC_ERROR };
    }

    const { error: acceptanceError } = await supabase.rpc(
      "accept_organization_invite",
      {
        p_invite_token_hash: hashInviteToken(rawToken),
        p_first_name: validation.data.firstName,
        p_last_name: validation.data.lastName,
        p_phone_number: validation.data.phoneNumber,
      },
    );

    if (acceptanceError) {
      if (acceptanceError.code === "P0002") {
        return { status: "invalid_invite", message: INVALID_INVITE_ERROR };
      }
      return { status: "error", message: GENERIC_ERROR };
    }
  } catch {
    return { status: "error", message: GENERIC_ERROR };
  }

  redirect("/provider/dashboard");
}

"use server";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

import { requireInternalAdmin } from "@/utils/supabase/dal";
import { createClient } from "@/utils/supabase/server";

import {
  type FieldErrors,
  validateOrganizationForm,
} from "./validation";

export type CreateOrganizationState = {
  status: "idle" | "validation_error" | "error" | "success";
  message?: string;
  fieldErrors?: FieldErrors;
  inviteUrl?: string;
};

function getApplicationOrigin(): string | undefined {
  const configuredUrl = process.env.APP_BASE_URL;
  if (!configuredUrl) return undefined;

  try {
    const url = new URL(configuredUrl);
    const isLoopback = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(
      url.hostname,
    );
    if (
      (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) ||
      url.username ||
      url.password
    ) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

export async function createOrganization(
  _previousState: CreateOrganizationState,
  formData: FormData,
): Promise<CreateOrganizationState> {
  await requireInternalAdmin();

  const result = validateOrganizationForm(formData);
  if (!result.data) {
    return {
      status: "validation_error",
      message: "Review the highlighted fields and try again.",
      fieldErrors: result.fieldErrors,
    };
  }

  const submissionId = String(formData.get("submissionId") ?? "")
    .trim()
    .toLowerCase();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      submissionId,
    )
  ) {
    return {
      status: "validation_error",
      message: "Refresh the page and try again.",
    };
  }

  const applicationOrigin = getApplicationOrigin();
  if (!applicationOrigin) {
    return {
      status: "error",
      message: "Organization creation is temporarily unavailable.",
    };
  }

  const supabase = createClient(await cookies());

  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const rawInviteToken = randomBytes(32).toString("base64url");
      const inviteTokenHash = createHash("sha256")
        .update(rawInviteToken)
        .digest("hex");

      const { error } = await supabase.rpc("create_organization_with_invite", {
        p_name: result.data.organizationName,
        p_organization_type: result.data.organizationType,
        p_company_phone: result.data.companyPhone,
        p_recipient_email: result.data.recipientEmail,
        p_address_line_1: result.data.addressLine1,
        p_address_line_2: result.data.addressLine2,
        p_city: result.data.city,
        p_state: result.data.state,
        p_postal_code: result.data.postalCode,
        p_country: result.data.country,
        p_invite_token_hash: inviteTokenHash,
        p_submission_id: submissionId,
      });

      if (!error) {
        return {
          status: "success",
          message: "Organization created. Copy the invite link below.",
          inviteUrl: new URL(`/invite/${rawInviteToken}`, applicationOrigin).href,
        };
      }

      if (error.code === "P0001") {
        return {
          status: "error",
          message: "This form was already submitted. Refresh to start again.",
        };
      }

      if (error.code !== "23505") break;
    }
  } catch {
    return {
      status: "error",
      message: "We could not create the organization. Please try again.",
    };
  }

  return {
    status: "error",
    message: "We could not create the organization. Please try again.",
  };
}

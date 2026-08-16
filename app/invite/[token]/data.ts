import { cookies } from "next/headers";

import { createClient } from "@/utils/supabase/server";

import { hashInviteToken, isValidRawInviteToken } from "./token";

export type OrganizationInviteDetails = {
  organizationName: string;
  recipientEmail: string;
};

export async function getOrganizationInviteDetails(
  rawToken: string,
): Promise<OrganizationInviteDetails | null> {
  if (!isValidRawInviteToken(rawToken)) return null;

  const supabase = createClient(await cookies());
  const { data, error } = await supabase.rpc("get_organization_invite", {
    p_invite_token_hash: hashInviteToken(rawToken),
  });

  if (error || !Array.isArray(data) || data.length !== 1) return null;

  const invite = data[0] as {
    organization_name?: unknown;
    recipient_email?: unknown;
  };

  if (
    typeof invite.organization_name !== "string" ||
    typeof invite.recipient_email !== "string"
  ) {
    return null;
  }

  return {
    organizationName: invite.organization_name,
    recipientEmail: invite.recipient_email,
  };
}

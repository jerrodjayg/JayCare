import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { EpicError, SANDBOX_ISSUER } from "./smart";
import { getConfig } from "./server";

export type EpicBinding = { userId: string; connectionId: string; organizationId: string };
export async function requireEpicAccess() {
  const client = createClient(await cookies());
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new EpicError("Sign in to JayCare to continue this Epic launch.", 401);
  const connectionId = process.env.EPIC_CONNECTION_ID;
  if (!connectionId || !/^[0-9a-f-]{36}$/i.test(connectionId)) throw new EpicError("An approved Epic connection must be configured.", 503);
  const { data, error } = await client.rpc("authorized_epic_connection", {
    connection_id: connectionId, expected_client_id: getConfig().clientId, expected_issuer: SANDBOX_ISSUER,
  });
  if (error || typeof data !== "string") throw new EpicError("Your account cannot access this Epic connection.", 403);
  return { client, binding: { userId: user.id, connectionId, organizationId: data } satisfies EpicBinding };
}
export function sameBinding(a: EpicBinding | undefined, b: EpicBinding) {
  return !!a && a.userId === b.userId && a.connectionId === b.connectionId && a.organizationId === b.organizationId;
}

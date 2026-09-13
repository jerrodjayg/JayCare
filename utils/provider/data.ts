import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { requireUser } from "@/utils/supabase/dal";
import { createClient } from "@/utils/supabase/server";
import { listProviderOrganizations } from "./queries.ts";

// React cache is request-scoped; memberships never persist between requests.
// Keep the verified identity and Supabase client on the server. Only explicit
// display fields are passed to components.
export const getProviderContext = cache(async () => {
  const user = await requireUser();
  const client = createClient(await cookies());
  const organizations = await listProviderOrganizations(client, user.id);
  return { email: user.email ?? "", organizations, client };
});

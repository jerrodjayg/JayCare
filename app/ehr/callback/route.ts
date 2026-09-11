import type { NextRequest } from "next/server";
import { finishLaunch } from "@/utils/epic/smart";
import { COOKIE_NAME, getConfig, screen } from "@/utils/epic/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const patient = await finishLaunch(request.nextUrl.searchParams,
      request.cookies.get(COOKIE_NAME)?.value, getConfig());
    // Only these demographics reach HTML. No tokens are stored in cookies or a client session.
    return screen(patient);
  } catch (error) {
    return screen(undefined, error);
  }
}

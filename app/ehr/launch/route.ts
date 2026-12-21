import { type NextRequest, NextResponse } from "next/server";
import { startLaunch, TRANSACTION_SECONDS, EpicError } from "@/utils/epic/smart";
import { COOKIE_NAME, cookieOptions, getConfig, privateResponse, screen } from "@/utils/epic/server";
import { requireEpicAccess } from "@/utils/epic/access";
import { pendingLaunch, PENDING_COOKIE } from "@/utils/epic/pending";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const config = getConfig();
    if (request.nextUrl.origin !== new URL(config.redirectUri).origin) {
      throw new EpicError("Launch JayCare on the same domain as its registered Epic callback.");
    }
    let binding;
    try { ({ binding } = await requireEpicAccess()); }
    catch (error) {
      if (!(error instanceof EpicError) || error.status !== 401) throw error;
      const response = NextResponse.redirect(new URL("/login?next=epic", request.url));
      response.cookies.set(PENDING_COOKIE, pendingLaunch(request.nextUrl.searchParams), { ...cookieOptions, maxAge: 600 });
      return privateResponse(response);
    }
    const launch = await startLaunch(request.nextUrl.searchParams, config, fetch, binding);
    const response = NextResponse.redirect(launch.authorizationUrl, 302);
    response.cookies.set(COOKIE_NAME, launch.cookie, { ...cookieOptions, maxAge: TRANSACTION_SECONDS });
    return privateResponse(response);
  } catch (error) {
    return screen(undefined, error);
  }
}

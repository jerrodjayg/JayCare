import { type NextRequest, NextResponse } from "next/server";
import { exchangeLaunch } from "@/utils/epic/smart";
import { COOKIE_NAME, cookieOptions, getConfig, privateResponse, screen } from "@/utils/epic/server";
import { createVisitSession, SESSION_COOKIE } from "@/utils/epic/visit-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await exchangeLaunch(request.nextUrl.searchParams,
      request.cookies.get(COOKIE_NAME)?.value, getConfig());
    const id = await createVisitSession(session);
    // Redirect strips single-use OAuth parameters. First visit GET builds the snapshot.
    const response = NextResponse.redirect(new URL("/ehr/visit", request.url), 303);
    response.cookies.set(SESSION_COOKIE, id, { ...cookieOptions, maxAge: Math.max(1, Math.floor((session.expiresAt - Date.now()) / 1000)) });
    response.cookies.set(COOKIE_NAME, "", { ...cookieOptions, maxAge: 0 });
    return privateResponse(response);
  } catch (error) {
    return screen(undefined, error);
  }
}

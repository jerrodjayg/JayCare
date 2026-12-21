import { type NextRequest, NextResponse } from "next/server";
import { exchangeLaunch } from "@/utils/epic/smart";
import { COOKIE_NAME, cookieOptions, getConfig, privateResponse, screen } from "@/utils/epic/server";
import { createVisitSession, SESSION_COOKIE } from "@/utils/epic/visit-service";
import { requireEpicAccess, sameBinding } from "@/utils/epic/access";
import { EpicError } from "@/utils/epic/smart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { binding } = await requireEpicAccess();
    const session = await exchangeLaunch(request.nextUrl.searchParams,
      request.cookies.get(COOKIE_NAME)?.value, getConfig());
    if (!sameBinding(session.binding, binding)) throw new EpicError("Epic launch account changed. Relaunch from Epic.", 403);
    const id = await createVisitSession(session);
    // Redirect strips single-use OAuth parameters. First visit GET builds the snapshot.
    const response = NextResponse.redirect(new URL("/ehr/import", request.url), 303);
    response.cookies.set(SESSION_COOKIE, id, { ...cookieOptions, maxAge: Math.max(1, Math.floor((session.expiresAt - Date.now()) / 1000)) });
    response.cookies.set(COOKIE_NAME, "", { ...cookieOptions, maxAge: 0 });
    return privateResponse(response);
  } catch (error) {
    return screen(undefined, error);
  }
}

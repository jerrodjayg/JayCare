import { NextRequest, NextResponse } from "next/server";
import { requireEpicAccess } from "@/utils/epic/access";
import { resumeLaunch, PENDING_COOKIE } from "@/utils/epic/pending";
import { startLaunch, TRANSACTION_SECONDS } from "@/utils/epic/smart";
import { COOKIE_NAME, cookieOptions, getConfig, privateResponse, screen } from "@/utils/epic/server";
export async function GET(request: NextRequest) {
  try {
    const { binding } = await requireEpicAccess();
    const launch = await startLaunch(resumeLaunch(request.cookies.get(PENDING_COOKIE)?.value), getConfig(), fetch, binding);
    const response = NextResponse.redirect(launch.authorizationUrl);
    response.cookies.set(COOKIE_NAME, launch.cookie, { ...cookieOptions, maxAge: TRANSACTION_SECONDS });
    response.cookies.set(PENDING_COOKIE, "", { ...cookieOptions, maxAge: 0 });
    return privateResponse(response);
  } catch (error) { return screen(undefined, error); }
}

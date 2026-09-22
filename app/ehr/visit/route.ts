import { NextResponse, type NextRequest } from "next/server";
import { EpicError } from "@/utils/epic/smart";
import { privateResponse, getConfig } from "@/utils/epic/server";
import { getJayCareVisit, refreshJayCareVisit, SESSION_COOKIE } from "@/utils/epic/visit-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function respond(request: NextRequest, refresh: boolean) {
  try {
    if (refresh && request.headers.get("origin") !== new URL(getConfig().redirectUri).origin) {
      throw new EpicError("Refresh must originate from JayCare.", 403);
    }
    const id = request.cookies.get(SESSION_COOKIE)?.value ?? "";
    const visit = await (refresh ? refreshJayCareVisit(id) : getJayCareVisit(id));
    return privateResponse(NextResponse.json(visit));
  } catch (error) {
    return privateResponse(NextResponse.json({ error: error instanceof EpicError ? error.message : "Unable to load Epic visit." },
      { status: error instanceof EpicError ? error.status : 500 }));
  }
}
export const GET = (request: NextRequest) => respond(request, false);
export const POST = (request: NextRequest) => respond(request, true);

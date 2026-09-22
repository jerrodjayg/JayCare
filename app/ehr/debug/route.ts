import { NextResponse, type NextRequest } from "next/server";
import { EpicError, escapeHtml } from "@/utils/epic/smart";
import { privateResponse } from "@/utils/epic/server";
import { getJayCareVisit, SESSION_COOKIE } from "@/utils/epic/visit-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(request: NextRequest) {
  if (process.env.EPIC_DEBUG_VIEW !== "true") return privateResponse(new NextResponse(null, { status: 404 }));
  try {
    const visit = await getJayCareVisit(request.cookies.get(SESSION_COOKIE)?.value ?? "");
    return privateResponse(new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8"><title>JayCare sandbox visit</title><h1>Normalized Epic sandbox visit</h1><p>Session-protected development view. Reloading uses the saved snapshot.</p><pre>${escapeHtml(JSON.stringify(visit, null, 2))}</pre></html>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } }));
  } catch (error) {
    return privateResponse(NextResponse.json({ error: error instanceof EpicError ? error.message : "Unable to load Epic visit." },
      { status: error instanceof EpicError ? error.status : 500 }));
  }
}

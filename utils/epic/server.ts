import "server-only";
import { NextResponse } from "next/server";
import { EpicError, escapeHtml, type EpicConfig, type PatientSummary } from "./smart";

export const COOKIE_NAME = "jaycare_epic_launch";
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/ehr" };

export function getConfig(): EpicConfig {
  const clientId = process.env.EPIC_CLIENT_ID;
  const clientSecret = process.env.EPIC_CLIENT_SECRET;
  const redirectUri = process.env.EPIC_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) throw new EpicError("Epic sandbox integration is not configured.", 503);
  const url = new URL(redirectUri);
  const local = process.env.NODE_ENV !== "production" && url.hostname === "localhost" && url.protocol === "http:";
  if ((!local && url.protocol !== "https:") || url.username || url.password || url.search || url.hash || url.pathname !== "/ehr/callback") {
    throw new EpicError("Epic redirect URI configuration is invalid.", 503);
  }
  return { clientId, clientSecret, redirectUri };
}

export function privateResponse(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.headers.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  return response;
}

export function screen(patient?: PatientSummary, error?: unknown): NextResponse {
  const status = error ? error instanceof EpicError ? error.status : 500 : 200;
  const title = patient ? "Epic connection successful" : "Unable to open Epic patient";
  const message = error instanceof EpicError ? error.message : "An unexpected error occurred. Relaunch JayCare from Epic.";
  const details = patient ? `<p>Sandbox patient retrieved from your Epic launch.</p><dl>${[
    ["Name", patient.name], ["Date of birth", patient.birthDate], ["Administrative gender", patient.gender], ["FHIR patient ID", patient.id],
  ].map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>` : `<p>${escapeHtml(message)}</p>`;
  const response = new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | JayCare</title><style>body{margin:0;background:#f4f8f7;color:#153b35;font:16px system-ui,sans-serif}main{max-width:600px;margin:10vh auto;padding:32px;background:white;border:1px solid #dce7e3;border-radius:16px}h1{font-size:28px}dt{font-weight:600;margin-top:20px}dd{margin:4px 0;overflow-wrap:anywhere}small{color:#526b65}</style></head><body><main><small>JayCare · Epic sandbox</small><h1>${title}</h1>${details}<p>To start again, launch JayCare from the patient chart in Epic.</p></main></body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
  response.cookies.set(COOKIE_NAME, "", { ...cookieOptions, maxAge: 0 });
  return privateResponse(response);
}

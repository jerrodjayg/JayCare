import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/proxy";

export async function proxy(request: NextRequest) {
  // This exact path contains only synthetic data. Its page returns 404 outside development.
  // Skip Supabase here so visual review works without auth/database configuration.
  if (request.nextUrl.pathname === "/dev/summary") return NextResponse.next();
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!ehr(?:/|$)|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

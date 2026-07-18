import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const updateSession = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(supabaseUrl!, supabaseKey!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );

        supabaseResponse = NextResponse.next({
          request,
        });

        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  // IMPORTANT: getUser() must run here so the session cookie is refreshed on
  // every request. Do not add other logic between createServerClient and here.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  // Match the /provider segment exactly, not a "/provider" prefix, so a future
  // public route like /providers is not accidentally gated behind auth.
  const isProtectedRoute =
    pathname === "/provider" || pathname.startsWith("/provider/");
  const isAuthRoute = pathname === "/login" || pathname === "/create-account";

  // Optimistic gate: send unauthenticated users away from protected routes.
  // This is a first line of defense only — pages still verify the session
  // server-side via the DAL (utils/supabase/dal.ts).
  if (!user && isProtectedRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return redirectPreservingCookies(url, supabaseResponse);
  }

  // Keep authenticated users out of the auth pages.
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/provider/dashboard";
    return redirectPreservingCookies(url, supabaseResponse);
  }

  return supabaseResponse;
};

// When redirecting we must carry over any auth cookies that getUser() refreshed
// onto the supabaseResponse, otherwise the refreshed session would be dropped.
const redirectPreservingCookies = (url: URL, from: NextResponse) => {
  const response = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie);
  });
  return response;
};

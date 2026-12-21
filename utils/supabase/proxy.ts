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
  // Match protected segments exactly, not broad prefixes, so future public
  // routes such as /providers are not accidentally gated behind auth.
  const isProtectedProviderRoute =
    pathname === "/provider" || pathname.startsWith("/provider/");
  const isProtectedInternalRoute =
    pathname === "/internal" ||
    (pathname.startsWith("/internal/") && pathname !== "/internal/login");
  const isAuthRoute = pathname === "/login" || pathname === "/create-account";

  // Optimistic gate: send unauthenticated users away from protected routes.
  // This is authentication-only defense in depth. Internal authorization is
  // evaluated server-side by requireInternalAdmin(), never in the Proxy.
  if (!user && isProtectedInternalRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/internal/login";
    return redirectPreservingCookies(url, supabaseResponse);
  }

  if (!user && isProtectedProviderRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return redirectPreservingCookies(url, supabaseResponse);
  }

  // Keep authenticated users out of the auth pages.
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = request.nextUrl.searchParams.get("next") === "epic" ? "/ehr/resume" : "/provider/dashboard";
    url.search = "";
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

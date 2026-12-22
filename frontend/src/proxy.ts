import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "aftertrace_session";
const APP_PREFIXES = ["/dashboard", "/scenarios", "/templates", "/simulations", "/compare", "/reports", "/settings"];
const AUTH_PAGES = ["/login", "/register"];

// Fast redirect based on cookie presence only. The backend is the authority: every
// API request is still validated there, and an invalid cookie leads to /login.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (!hasSession && APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  if (hasSession && (pathname === "/" || AUTH_PAGES.includes(pathname)) && !request.nextUrl.searchParams.has("expired")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/register", "/dashboard/:path*", "/scenarios/:path*", "/templates/:path*", "/simulations/:path*", "/compare/:path*", "/reports/:path*", "/settings/:path*"],
};

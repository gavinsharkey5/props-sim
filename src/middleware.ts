import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, authRequired, checkSession, sessionCookie } from "@/lib/auth";

const CRON_PATHS = ["/api/paper/run", "/api/lines/run", "/api/snaps/run"];

/** Everything needs a signed-in user except the login pages and their API. */
export async function middleware(req: NextRequest) {
  if (!authRequired()) return NextResponse.next();
  // Vercel's scheduled runs sign in with CRON_SECRET instead of a session
  const cron = process.env.CRON_SECRET;
  if (cron && CRON_PATHS.includes(req.nextUrl.pathname) && req.headers.get("authorization") === `Bearer ${cron}`) return NextResponse.next();
  const { email, renew } = await checkSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (email) {
    const res = NextResponse.next();
    if (renew) res.cookies.set(SESSION_COOKIE, renew, sessionCookie);
    return res;
  }
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" && !search ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|move$|api/auth|_next/static|_next/image|favicon.ico|icon|apple-icon|robots.txt).*)"],
};

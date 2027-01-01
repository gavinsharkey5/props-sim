import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, authRequired, readSession } from "@/lib/auth";

const CRON_PATHS = ["/api/paper/run", "/api/lines/run", "/api/snaps/run"];

/** Everything needs a signed-in user except the login page and its API. */
export async function middleware(req: NextRequest) {
  if (!authRequired()) return NextResponse.next();
  // Vercel's scheduled runs sign in with CRON_SECRET instead of a session
  const cron = process.env.CRON_SECRET;
  if (cron && CRON_PATHS.includes(req.nextUrl.pathname) && req.headers.get("authorization") === `Bearer ${cron}`) return NextResponse.next();
  const email = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (email) return NextResponse.next();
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

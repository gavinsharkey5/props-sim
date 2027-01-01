import { NextResponse } from "next/server";
import { SESSION_COOKIE, checkPassword, makeSession, makeSupaSession, parseUsers, sessionCookie } from "@/lib/auth";
import { clientIp, missingSettings, signIn, supabaseOn } from "@/lib/supabaseAuth";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const wrong = async () => {
  await new Promise((r) => setTimeout(r, 600)); // slow down guessing
  return fail("Wrong email or password.", 401);
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { email?: string; password?: string } | null;
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  let session: string;
  if (supabaseOn()) {
    const missing = missingSettings();
    if (missing.length) {
      console.error("Supabase login is missing", missing.join(", "));
      return fail("Login isn't set up yet.", 503);
    }
    if (!email || !password) return wrong();
    const r = await signIn(email, password, clientIp(req));
    if (!r.ok) {
      if (r.status === 429) return fail("Too many tries. Wait a few minutes.", 429);
      if (["invalid_credentials", "invalid_grant", "email_not_confirmed", "user_banned", "validation_failed"].includes(r.code)) return wrong();
      console.error("Supabase sign-in failed", r.status, r.code);
      return fail("Couldn't check your login. Try again soon.", 503);
    }
    session = await makeSupaSession(r.value.account);
  } else {
    if (!parseUsers(process.env.AUTH_USERS).length) return fail("Login isn't set up yet (no AUTH_USERS).", 503);
    if (!email || !password || !checkPassword(email, password)) return wrong();
    session = await makeSession(email);
  }
  const res = NextResponse.json({ ok: true, email });
  res.cookies.set(SESSION_COOKIE, session, sessionCookie);
  return res;
}

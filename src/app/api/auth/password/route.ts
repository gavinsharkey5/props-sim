import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, makeSupaSession, sessionCookie } from "@/lib/auth";
import { MIN_PASSWORD } from "@/lib/passwordRule";
import { clientIp, missingSettings, openEmailLink, setPassword, supabaseOn } from "@/lib/supabaseAuth";

const OPENED = "ps_opened"; // an email link works once, so a rejected password needs its access kept for the next try
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** POST { type, token, password }: set the password from an invite or reset email, then sign in. */
export async function POST(req: NextRequest) {
  if (!supabaseOn() || missingSettings().length) return fail("Password setup isn't available.", 503);
  const b = (await req.json().catch(() => null)) as { type?: string; token?: string; password?: string } | null;
  const type = b?.type, link = String(b?.token ?? ""), password = String(b?.password ?? "");
  if ((type !== "invite" && type !== "recovery") || !/^[\w-]{10,200}$/.test(link)) return fail("This link isn't valid.", 400);
  if (password.length < MIN_PASSWORD) return fail(`Use at least ${MIN_PASSWORD} characters.`, 400);

  const ip = clientIp(req), now = Date.now();
  const [openedLink, openedToken] = (req.cookies.get(OPENED)?.value ?? "").split("|");
  let token = openedLink === link ? openedToken : "";
  if (!token) {
    const r = await openEmailLink(type, link, ip);
    if (!r.ok) {
      if (r.status === 429) return fail("Too many tries. Wait a few minutes.", 429);
      if (r.status === 0 || r.status >= 500) return fail("Couldn't reach the login service. Try again soon.", 503);
      return fail("This link expired or was already used.", 410);
    }
    token = r.value.token;
  }
  const saved = await setPassword(token, password, now, ip);
  if (!saved.ok) {
    console.error("Supabase password change failed", saved.status, saved.code);
    const res = saved.code === "weak_password" ? fail("That password is too easy to guess. Try another.", 400)
      : saved.code === "same_password" ? fail("That's your current password. Pick a new one.", 400)
      : saved.status === 401 || saved.status === 403 ? fail("This link expired or was already used.", 410)
      : fail("Couldn't save the password. Try again.", 503);
    res.cookies.set(OPENED, `${link}|${token}`, { ...sessionCookie, sameSite: "strict", path: "/api/auth/password", maxAge: 600 });
    return res;
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await makeSupaSession(saved.value, now), sessionCookie);
  res.cookies.set(OPENED, "", { path: "/api/auth/password", maxAge: 0 });
  return res;
}

import { NextResponse } from "next/server";
import { clientIp, missingSettings, sendReset, supabaseOn } from "@/lib/supabaseAuth";

/** POST { email }: email a reset link. The answer never says whether that email has a login. */
export async function POST(req: Request) {
  if (!supabaseOn() || missingSettings().length) return NextResponse.json({ error: "Password reset isn't set up." }, { status: 503 });
  const email = String(((await req.json().catch(() => null)) as { email?: string } | null)?.email ?? "").trim().toLowerCase();
  if (!/^\S+@\S+$/.test(email)) return NextResponse.json({ error: "Enter your email." }, { status: 400 });
  const r = await sendReset(email, clientIp(req));
  if (!r.ok) {
    console.error("Supabase reset email failed", r.status, r.code);
    // Supabase only answers some limits for real accounts, so those look like success here
    if (r.status === 0 || r.status >= 500) return NextResponse.json({ error: "Couldn't send the email. Try again soon." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}

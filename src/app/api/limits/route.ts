import { NextResponse, type NextRequest } from "next/server";
import { accountKey, loadLimits, saveLimits } from "@/lib/account/server";
import { archiveEnabled } from "@/lib/archive/server";
import { SESSION_COOKIE, readSession } from "@/lib/auth";
import { cleanLimits, type BetLimits } from "@/lib/betLimits";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function answer(req: NextRequest, run: (email: string | null) => Promise<BetLimits | null>) {
  const email = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  try {
    return NextResponse.json({ user: accountKey(email), limits: await run(email) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("account limits", e);
    return fail("Couldn't reach storage", 500);
  }
}

/** GET: this account's bet limits (null when none were ever saved). */
export async function GET(req: NextRequest) {
  return archiveEnabled() ? answer(req, loadLimits) : fail("Storage isn't configured", 503);
}

/** PUT { limits }: replace them. */
export async function PUT(req: NextRequest) {
  if (!archiveEnabled()) return fail("Storage isn't configured", 503);
  const limits = cleanLimits(((await req.json().catch(() => null)) as { limits?: unknown } | null)?.limits);
  return limits ? answer(req, (email) => saveLimits(email, limits)) : fail("Need limits", 400);
}

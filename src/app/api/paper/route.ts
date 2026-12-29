import { NextResponse, type NextRequest } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { SESSION_COOKIE, readSession } from "@/lib/auth";
import { loadBets, loadLadders } from "@/lib/paper/server";

export const dynamic = "force-dynamic";

/** GET: every bet the site paper traded, plus the ladder rungs this user added. */
export async function GET(req: NextRequest) {
  if (!archiveEnabled()) return NextResponse.json({ enabled: false, bets: [] });
  const [bets, ladders] = await Promise.all([loadBets(), readSession(req.cookies.get(SESSION_COOKIE)?.value).then(loadLadders)]);
  return NextResponse.json({ enabled: true, bets: [...bets, ...ladders] }, { headers: { "Cache-Control": "no-store" } });
}

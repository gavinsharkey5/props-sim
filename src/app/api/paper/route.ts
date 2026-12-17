import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { loadBets } from "@/lib/paper/server";

export const dynamic = "force-dynamic";

/** GET: every paper-traded double-double / triple-double bet. */
export async function GET() {
  if (!archiveEnabled()) return NextResponse.json({ enabled: false, bets: [] });
  return NextResponse.json({ enabled: true, bets: await loadBets() }, { headers: { "Cache-Control": "no-store" } });
}

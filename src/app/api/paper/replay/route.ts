import { NextResponse } from "next/server";
import { archiveEnabled, readJson } from "@/lib/archive/server";
import { replayPath, type PackedReplay } from "@/lib/paper/replay";

export const dynamic = "force-dynamic";

/** GET ?sport=NBA|NFL: past games run through the Paper Trades rules afterward. Read only; the live bets are elsewhere. */
export async function GET(req: Request) {
  const sport = new URL(req.url).searchParams.get("sport") === "NFL" ? "NFL" : "NBA";
  const d = archiveEnabled() ? await readJson<PackedReplay>(replayPath(sport)) : null;
  return NextResponse.json(d ?? { cols: [], rows: [] }, { headers: { "Cache-Control": "private, max-age=3600" } });
}

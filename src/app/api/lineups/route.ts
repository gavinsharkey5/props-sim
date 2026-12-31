import { NextResponse } from "next/server";
import { fetchBoard, startersByTeam } from "@/lib/lineupBoard";

export const dynamic = "force-dynamic";

/** GET: today's NBA games with starters and injured players, and the starting fives by team. Shared for a minute so visitors don't each hit the source. */
export async function GET() {
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const board = await fetchBoard(day);
  return NextResponse.json(
    { lineups: startersByTeam(board?.games ?? []), games: board?.games ?? null, source: board?.source, at: new Date().toISOString() },
    { headers: { "Cache-Control": board?.games.length ? "public, s-maxage=60, stale-while-revalidate=60" : "no-store" } },
  );
}

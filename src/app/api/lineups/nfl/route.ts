import { NextResponse } from "next/server";
import { fetchNflBoard } from "@/lib/data/nflLineups";

export const dynamic = "force-dynamic";

/** GET: this week's NFL games with both teams' lineups and injuries. Shared for a minute so visitors don't each hit ESPN. */
export async function GET() {
  const board = await fetchNflBoard();
  return NextResponse.json({ board, at: new Date().toISOString() }, { headers: { "Cache-Control": board ? "public, s-maxage=60, stale-while-revalidate=60" : "no-store" } });
}

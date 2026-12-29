import { NextResponse } from "next/server";
import { teammatePool } from "@/lib/data/espn";
import { parseSport } from "@/lib/data/route-util";

export const maxDuration = 60;

/** Everyone on a team's roster who can change a player's numbers, for the with/without filter: /api/teammates?sport=NBA&team=NBA-DEN */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const sport = parseSport(q.get("sport") ?? "");
  const team = q.get("team") ?? "";
  if (!sport || !team) return NextResponse.json({ error: "sport, team required" }, { status: 400 });
  const players = await teammatePool(sport, team);
  if (!players.length) return NextResponse.json({ error: "ESPN did not return this roster" }, { status: 502 });
  return NextResponse.json({ players }, { headers: { "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400" } });
}

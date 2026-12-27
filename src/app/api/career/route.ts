import { NextResponse } from "next/server";
import { espnCareerVs } from "@/lib/data/espn";
import { addSnaps, pastSnaps } from "@/lib/data/snaps";
import { parseSport } from "@/lib/data/route-util";

export const maxDuration = 60;

/** Every game of a player's career against one team. Loaded per player: doing the whole slate would slow the odds. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const sport = parseSport(q.get("sport") ?? "");
  const player = q.get("player") ?? "", opp = q.get("opp") ?? "";
  if (!sport || !player || !opp) return NextResponse.json({ error: "sport, player, opp required" }, { status: 400 });
  const athleteId = player.slice(sport.length + 1);
  // sample players and players missing from ESPN's rosters have no ESPN id
  if (!/^\d+$/.test(athleteId)) return NextResponse.json({ games: [], missing: [] });
  const r = await espnCareerVs(sport, athleteId, opp);
  if (!r) return NextResponse.json({ error: "ESPN did not return this player's history" }, { status: 502 });
  let { games } = r;
  if (sport === "NFL" && games.length) {
    const seasons = Array.from(new Set(games.map((g) => g.season))).filter((y) => y >= 2012); // snap counts start in 2012
    games = addSnaps({ [player]: games }, await pastSnaps(seasons))[player];
  }
  return NextResponse.json({ games, missing: r.missing }, { headers: { "Cache-Control": r.missing.length ? "no-store" : "public, s-maxage=21600, stale-while-revalidate=86400" } });
}

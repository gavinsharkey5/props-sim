import { NextResponse } from "next/server";
import { espnPlayerLog } from "@/lib/data/espn";
import { lastSeasonEspn } from "@/lib/data/oddsapi";
import { addSnaps, nflSnaps } from "@/lib/data/snaps";
import { parseSport } from "@/lib/data/route-util";

export const maxDuration = 60;

/** One player's games from this season and last, for players without props today. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const sport = parseSport(q.get("sport") ?? "");
  const player = q.get("player") ?? "";
  if (!sport || !player) return NextResponse.json({ error: "sport, player required" }, { status: 400 });
  const athleteId = player.slice(sport.length + 1);
  // sample players and players missing from ESPN's rosters have no ESPN id
  if (!/^\d+$/.test(athleteId)) return NextResponse.json({ error: "no game log for this player" }, { status: 404 });
  const last = lastSeasonEspn(sport);
  const [r, snaps] = await Promise.all([espnPlayerLog(sport, athleteId, last), sport === "NFL" ? nflSnaps(last + 1).catch(() => ({})) : null]);
  if (!r) return NextResponse.json({ error: "ESPN did not return this player's games" }, { status: 502 });
  // game logs name a season by the year it starts; `last` is the end year for the NBA, so that is this season's start
  const logs = snaps ? addSnaps({ [player]: r.logs }, snaps)[player] : r.logs;
  return NextResponse.json({ ...r, logs, season: sport === "NBA" ? last : last + 1 }, { headers: { "Cache-Control": r.missing ? "no-store" : "public, s-maxage=1800, stale-while-revalidate=21600" } });
}

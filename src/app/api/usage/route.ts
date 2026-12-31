import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { archiveEnabled } from "@/lib/archive/server";
import { redZoneSeason } from "@/lib/data/redZoneStore";
import { currentSeason, snapSeason } from "@/lib/data/snapStore";
import { nflverseCsv } from "@/lib/data/snaps";
import { targetSeason } from "@/lib/data/targetStore";
import { usageGames } from "@/lib/usage";

export const maxDuration = 60;

/** Each game's date, by nflverse's game id. */
const gameDays = (season: number) => unstable_cache(async () =>
  Object.fromEntries((await nflverseCsv("schedules/games.csv")).filter((g) => Number(g.season) >= season - 1).map((g) => [g.game_id, g.gameday])),
["nfl-game-days-v1", String(season)], { revalidate: 86400, tags: ["nflverse"] })();

/** GET ?player=NFL-4361307: his snaps and targets by game, this season and last, from the saved copies. */
export async function GET(req: Request) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  const id = new URL(req.url).searchParams.get("player")?.match(/^NFL-(\d+)$/)?.[1];
  if (!id) return NextResponse.json({ error: "NFL player required" }, { status: 400 });
  const cur = currentSeason();
  try {
    const [days, ...seasons] = await Promise.all([gameDays(cur), ...[cur - 1, cur].map((y) => Promise.all([snapSeason(y), targetSeason(y), redZoneSeason(y).catch(() => null)]))]);
    if (seasons.every(([s]) => !s)) return NextResponse.json({ error: "No snap counts saved yet" }, { status: 404 });
    return NextResponse.json({ games: seasons.flatMap(([s, t, z]) => (s ? usageGames(id, s, t, days, z) : [])) }, { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=21600" } });
  } catch (e) {
    console.error("player snaps and targets failed", e);
    return NextResponse.json({ error: "Snaps and targets didn't load" }, { status: 502 });
  }
}

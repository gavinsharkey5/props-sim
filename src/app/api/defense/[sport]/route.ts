import { NextResponse } from "next/server";
import { parseSport } from "@/lib/data/route-util";
import { defenseSupported, leagueBoxScores, POS_GROUPS, teamDefenseRows, type PosGroup } from "@/lib/data/defense";

export const maxDuration = 300;

/** Recent games by players of one position group against one team: /api/defense/NBA?team=NBA-SAS&group=C */
export async function GET(req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  if (!sport) return NextResponse.json({ error: "unknown sport" }, { status: 404 });
  if (!defenseSupported(sport)) return NextResponse.json({ rows: [], supported: false });
  const u = new URL(req.url);
  const team = u.searchParams.get("team") ?? "";
  const group = (u.searchParams.get("group") ?? "G").toUpperCase() as PosGroup;
  if (!POS_GROUPS.includes(group)) return NextResponse.json({ error: "bad group" }, { status: 400 });
  const games = await leagueBoxScores();
  const rows = teamDefenseRows(games, team, group);
  return NextResponse.json({ rows, supported: true, games: games.length }, { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" } });
}

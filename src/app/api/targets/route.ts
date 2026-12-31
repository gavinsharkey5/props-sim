import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { snapIndex, snapSeason } from "@/lib/data/snapStore";
import { targetIndex, targetSeason } from "@/lib/data/targetStore";
import { targetView } from "@/lib/targets";
import { teamByAbbr } from "@/lib/teams";

export const dynamic = "force-dynamic";

/** GET ?team=ARI&season=2026: one team's targets, from the saved copy. No season, or one we don't have: the newest. */
export async function GET(req: Request) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  const q = new URL(req.url).searchParams, team = q.get("team") ?? "";
  if (!teamByAbbr("NFL", team)) return NextResponse.json({ error: "Unknown team" }, { status: 400 });
  const [index, snaps] = await Promise.all([targetIndex(), snapIndex()]);
  const seasons = Object.keys(index?.seasons ?? {}).filter((y) => snaps?.seasons[y]).map(Number).sort((a, b) => b - a);
  const asked = Number(q.get("season")), season = seasons.includes(asked) ? asked : seasons[0];
  const [t, s] = season ? await Promise.all([targetSeason(season), snapSeason(season)]) : [null, null];
  if (!t || !s) return NextResponse.json({ error: "No targets saved yet" }, { status: 404 });
  return NextResponse.json({ seasons, updated: t.updated, view: targetView(t, s, team) }, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
}

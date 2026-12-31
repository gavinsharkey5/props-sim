import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { snapIndex, snapSeason } from "@/lib/data/snapStore";
import { redZoneIndex, redZoneSeason } from "@/lib/data/redZoneStore";
import { redZoneView } from "@/lib/redZone";
import { teamByAbbr } from "@/lib/teams";

export const dynamic = "force-dynamic";

/** GET ?team=ARI&season=2026: one team's red zone plays, from the saved copy. No season, or one we don't have: the newest. */
export async function GET(req: Request) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  const q = new URL(req.url).searchParams, team = q.get("team") ?? "";
  if (!teamByAbbr("NFL", team)) return NextResponse.json({ error: "Unknown team" }, { status: 400 });
  const [index, snaps] = await Promise.all([redZoneIndex(), snapIndex()]);
  const seasons = Object.keys(index?.seasons ?? {}).filter((y) => snaps?.seasons[y]).map(Number).sort((a, b) => b - a);
  const asked = Number(q.get("season")), season = seasons.includes(asked) ? asked : seasons[0];
  const [t, s] = season ? await Promise.all([redZoneSeason(season), snapSeason(season)]) : [null, null];
  if (!t || !s) return NextResponse.json({ error: "No red zone plays saved yet" }, { status: 404 });
  return NextResponse.json({ seasons, updated: t.updated, view: redZoneView(t, s, team) }, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
}

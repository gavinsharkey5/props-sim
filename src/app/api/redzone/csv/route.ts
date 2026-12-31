import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { snapSeason } from "@/lib/data/snapStore";
import { redZoneSeason } from "@/lib/data/redZoneStore";
import { FIRST_SEASON } from "@/lib/snapCounts";
import { redZoneCsv } from "@/lib/redZone";

export const dynamic = "force-dynamic";

/** GET ?season=2026: every team's red zone plays as a spreadsheet file. */
export async function GET(req: Request) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  const season = Number(new URL(req.url).searchParams.get("season"));
  if (!Number.isInteger(season) || season < FIRST_SEASON || season > 2100) return NextResponse.json({ error: "Unknown season" }, { status: 400 });
  const [t, s] = await Promise.all([redZoneSeason(season), snapSeason(season)]);
  if (!t || !s) return NextResponse.json({ error: "Season not saved" }, { status: 404 });
  return new Response(redZoneCsv(t, s), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nfl-red-zone-${season}.csv"`, "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
}

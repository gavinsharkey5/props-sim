import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { snapSeason } from "@/lib/data/snapStore";
import { FIRST_SEASON, snapsCsv } from "@/lib/snapCounts";

export const dynamic = "force-dynamic";

/** GET ?season=2026: every team's snap counts as a spreadsheet file. */
export async function GET(req: Request) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  const season = Number(new URL(req.url).searchParams.get("season"));
  if (!Number.isInteger(season) || season < FIRST_SEASON || season > 2100) return NextResponse.json({ error: "Unknown season" }, { status: 400 });
  const data = await snapSeason(season);
  if (!data) return NextResponse.json({ error: "Season not saved" }, { status: 404 });
  return new Response(snapsCsv(data), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nfl-snap-counts-${season}.csv"`, "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
}

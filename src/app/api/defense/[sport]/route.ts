import { NextResponse } from "next/server";
import { parseSport } from "@/lib/data/route-util";
import { defenseRows, defenseSupported } from "@/lib/data/defense";
import { posGroupsFor, type PosGroup } from "@/lib/positions";

export const maxDuration = 300;

/** Recent games by players of one position group against one team: /api/defense/NBA?team=NBA-SAS&group=C or /api/defense/NFL?team=NFL-CIN&group=RB */
export async function GET(req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  if (!sport) return NextResponse.json({ error: "unknown sport" }, { status: 404 });
  if (!defenseSupported(sport)) return NextResponse.json({ rows: [], supported: false });
  const u = new URL(req.url);
  const team = u.searchParams.get("team") ?? "";
  const group = (u.searchParams.get("group") ?? posGroupsFor(sport)[0]).toUpperCase() as PosGroup;
  if (!posGroupsFor(sport).includes(group)) return NextResponse.json({ error: "bad group" }, { status: 400 });
  const rows = await defenseRows(sport, team, group).catch(() => null);
  if (!rows) return NextResponse.json({ error: "Box scores are unavailable right now" }, { status: 503 });
  return NextResponse.json({ rows, supported: true }, { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" } });
}

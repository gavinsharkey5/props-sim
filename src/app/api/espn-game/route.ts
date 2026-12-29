import { NextResponse } from "next/server";
import { espnScoreboard } from "@/lib/data/espn";
import { parseSport } from "@/lib/data/route-util";
import { espnGameUrl, gameDay } from "@/lib/espnGame";

export const dynamic = "force-dynamic";

/** Opens a game on ESPN: /api/espn-game?sport=NBA&date=2026-12-27&team=NBA-DEN */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const sport = parseSport(q.get("sport") ?? ""), day = gameDay(q.get("date") ?? ""), team = q.get("team") ?? "";
  if (!sport || !day || !team) return NextResponse.json({ error: "sport, date, team required" }, { status: 400 });
  const url = espnGameUrl(sport, day, team, await espnScoreboard(sport, day.replace(/-/g, "")));
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}

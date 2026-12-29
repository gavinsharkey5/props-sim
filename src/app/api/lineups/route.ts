import { NextResponse } from "next/server";
import { fetchLineups } from "@/lib/paper/lineups";

export const dynamic = "force-dynamic";

/** GET: tonight's NBA starting fives by team, and whether each is confirmed. Shared for a minute so visitors don't each hit the source. */
export async function GET() {
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const lineups = await fetchLineups(day);
  return NextResponse.json({ lineups: Object.fromEntries(lineups) }, { headers: { "Cache-Control": lineups.size ? "public, s-maxage=60, stale-while-revalidate=60" : "no-store" } });
}

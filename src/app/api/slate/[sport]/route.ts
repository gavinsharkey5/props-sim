import { NextResponse } from "next/server";
import { getProvider } from "@/lib/data/provider";
import { defenseSupported } from "@/lib/data/defense";
import { parseSport } from "@/lib/data/route-util";

export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  if (!sport) return NextResponse.json({ error: "unknown sport" }, { status: 404 });
  const data = await getProvider().getSlate(sport);
  // defense ranks still loading (first visit after a deploy): don't keep this copy
  const waiting = defenseSupported(sport) && !Object.keys(data.dvp).length;
  return NextResponse.json(data, { headers: { "Cache-Control": waiting ? "public, s-maxage=20" : "public, s-maxage=300, stale-while-revalidate=600" } });
}

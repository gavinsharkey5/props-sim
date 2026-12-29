import { NextResponse } from "next/server";
import { getProvider } from "@/lib/data/provider";
import { parseSport } from "@/lib/data/route-util";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  if (!sport) return NextResponse.json({ error: "unknown sport" }, { status: 404 });
  const data = await getProvider().getOdds(sport);
  // this answer is shared by every user, so the credits stay out of it; GET /api/refresh/<sport> has them
  const meta = data.meta && { ...data.meta, creditsRemaining: undefined, creditsUsed: undefined };
  return NextResponse.json({ ...data, meta }, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30" } });
}

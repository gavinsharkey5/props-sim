import { NextResponse, type NextRequest } from "next/server";
import { getProvider } from "@/lib/data/provider";
import { parseSport } from "@/lib/data/route-util";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** The Polymarket market behind each Polymarket price in one game: /api/liquidity/NFL?game=<our game id>. The page then reads each order book itself. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport), game = req.nextUrl.searchParams.get("game");
  if (!sport || !game) return NextResponse.json({ error: "unknown game" }, { status: 404 });
  try {
    const markets = (await getProvider().getPolymarkets?.(sport, game)) ?? {};
    return NextResponse.json({ markets }, { headers: { "Cache-Control": "public, s-maxage=300" } });
  } catch (e) {
    console.warn("Polymarket lookup failed", e);
    return NextResponse.json({ error: "Polymarket didn't answer" }, { status: 502 });
  }
}

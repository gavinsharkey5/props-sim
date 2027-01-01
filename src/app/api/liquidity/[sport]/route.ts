import { NextResponse, type NextRequest } from "next/server";
import { getProvider } from "@/lib/data/provider";
import { parseSport } from "@/lib/data/route-util";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Money available at Polymarket for one game: /api/liquidity/NFL?game=<our game id>. Shared by every user for as long as it lasts. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport), game = req.nextUrl.searchParams.get("game");
  if (!sport || !game) return NextResponse.json({ error: "unknown game" }, { status: 404 });
  try {
    const r = await getProvider().getDepth?.(sport, game);
    return NextResponse.json({ depth: r?.depth ?? {} }, { headers: { "Cache-Control": `public, s-maxage=${r?.seconds ?? 600}` } });
  } catch (e) {
    console.warn("Polymarket amounts failed", e);
    return NextResponse.json({ error: "Polymarket didn't answer" }, { status: 502 });
  }
}

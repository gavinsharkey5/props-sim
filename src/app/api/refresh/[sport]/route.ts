import { NextResponse } from "next/server";
import { getProvider } from "@/lib/data/provider";
import { parseSport } from "@/lib/data/route-util";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let last: Record<string, number> = {};

const lastGame: Record<string, number> = {};
const GAME_GAP_MS = 2 * 60000;

/** Re-pull odds for a sport now (spends credits). Throttled to once per 5 minutes per sport per instance.
 *  With ?game=<id>, re-pulls just that game (one event call), throttled to once per 2 minutes per game. */
export async function POST(req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  if (!sport) return NextResponse.json({ error: "unknown sport" }, { status: 404 });
  const p = getProvider();
  const game = new URL(req.url).searchParams.get("game");
  if (game) {
    if (!p.refreshGame) return NextResponse.json({ ok: true, provider: p.name, note: "mock data refreshes itself" });
    const since = Date.now() - Math.max(lastGame[game] ?? 0, (await p.gameAt?.(sport, game)) ?? 0);
    if (since < GAME_GAP_MS) return NextResponse.json({ ok: false, error: `Updated ${Math.round(since / 1000)}s ago. Try again in ${Math.ceil((GAME_GAP_MS - since) / 1000)}s.` }, { status: 429 });
    lastGame[game] = Date.now();
    try {
      const r = await p.refreshGame(sport, game);
      return NextResponse.json({ ok: true, at: r.at, ...r.meta });
    } catch (e) {
      delete lastGame[game];
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  if (!p.refresh) return NextResponse.json({ ok: true, provider: p.name, note: "mock data refreshes itself" });
  const builtAt = (await p.builtAt?.(sport)) ?? 0;
  const since = Date.now() - Math.max(last[sport] ?? 0, builtAt);
  if (since < 5 * 60000) return NextResponse.json({ ok: false, error: `Refreshed ${Math.round(since / 1000)}s ago — try again in ${Math.ceil((5 * 60000 - since) / 60000)} min` }, { status: 429 });
  last = { ...last, [sport]: Date.now() };
  const meta = await p.refresh(sport);
  return NextResponse.json({ ok: true, ...meta });
}

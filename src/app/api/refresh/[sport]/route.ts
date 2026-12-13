import { NextResponse } from "next/server";
import { getProvider } from "@/lib/data/provider";
import { parseSport } from "@/lib/data/route-util";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let last: Record<string, number> = {};

/** Re-pull odds for a sport now (spends credits). Throttled to once per 5 minutes per sport per instance. */
export async function POST(_req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  if (!sport) return NextResponse.json({ error: "unknown sport" }, { status: 404 });
  const p = getProvider();
  if (!p.refresh) return NextResponse.json({ ok: true, provider: p.name, note: "mock data refreshes itself" });
  const builtAt = (await p.builtAt?.(sport)) ?? 0;
  const since = Date.now() - Math.max(last[sport] ?? 0, builtAt);
  if (since < 5 * 60000) return NextResponse.json({ ok: false, error: `Refreshed ${Math.round(since / 1000)}s ago — try again in ${Math.ceil((5 * 60000 - since) / 60000)} min` }, { status: 429 });
  last = { ...last, [sport]: Date.now() };
  const meta = await p.refresh(sport);
  return NextResponse.json({ ok: true, ...meta });
}

import { NextResponse } from "next/server";
import { simulateNbaPlayer, NBA_MARKETS, fairAmerican, type NbaMarket } from "@/lib/nbaSim/engine";
import { NBA_POSITIONS, NBA_STATS, type NbaPosition, type NbaStat } from "@/lib/nbaSim/params";

/**
 * GET /api/sim/nba?pos=G&pts=24.5&reb=5.2&ast=6.8&blk=0.4&stl=1.1&tov=2.9&fg3m=2.6[&n=10000][&seed=1][&market=Points]
 * Returns the full ladder (fair over/under at every half point) for each market, plus DD/TD.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const pos = (q.get("pos") ?? "").toUpperCase() as NbaPosition;
  if (!NBA_POSITIONS.includes(pos)) return bad(`pos must be one of ${NBA_POSITIONS.join(", ")}`);
  const means: Partial<Record<NbaStat, number>> = {};
  for (const s of NBA_STATS) {
    const raw = q.get(s);
    if (raw == null || raw === "") continue;
    const v = Number(raw);
    if (!Number.isFinite(v) || v < 0 || v > 80) return bad(`${s} must be a number from 0 to 80`);
    means[s] = v;
  }
  if (!Object.keys(means).length) return bad("give at least one stat projection (pts, reb, ast, blk, stl, tov, fg3m)");
  const n = q.get("n") ? Math.round(Number(q.get("n"))) : 10000;
  if (!Number.isFinite(n) || n < 1000 || n > 100000) return bad("n must be 1,000 to 100,000");
  const seed = q.get("seed") ? Number(q.get("seed")) : undefined;
  if (seed != null && !Number.isFinite(seed)) return bad("seed must be a number");
  const only = q.get("market") as NbaMarket | null;
  if (only && !NBA_MARKETS.some((m) => m.key === only)) return bad(`market must be one of ${NBA_MARKETS.map((m) => m.key).join(", ")}`);

  const r = simulateNbaPlayer({ position: pos, means, nSims: n, seed });
  const markets = Object.fromEntries(
    NBA_MARKETS.filter((m) => !only || m.key === only).map((m) => {
      const x = r.markets[m.key];
      return [m.key, {
        mean: round(x.mean, 3), median: x.median, sd: round(x.sd, 3),
        histogram: x.histogram.filter((h) => h.games > 0),
        ladder: x.ladder.map((l) => ({ line: l.line, pOver: round(l.pOver, 4), pUnder: round(l.pUnder, 4), pPush: round(l.pPush, 4), overAmerican: fairAmerican(l.pOver), underAmerican: fairAmerican(l.pUnder) })),
      }];
    }),
  );
  return NextResponse.json({
    position: pos, inputs: means, nSims: r.nSims, ms: round(r.ms, 1),
    doubleDouble: { p: round(r.doubleDouble, 4), american: fairAmerican(r.doubleDouble) },
    tripleDouble: { p: round(r.tripleDouble, 4), american: fairAmerican(r.tripleDouble) },
    markets,
  }, { headers: { "Cache-Control": seed != null ? "public, max-age=3600" : "no-store" } });
}

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
const bad = (msg: string) => NextResponse.json({ error: msg }, { status: 400 });

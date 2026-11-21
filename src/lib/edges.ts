import { marketStats } from "./markets";
import { kellyFraction } from "./odds";
import type { EvalProp, Side } from "./evaluate";
import { fmtLine } from "@/components/ui";

/** One bettable opportunity: a prop, a side, and the best price at one of the user's books. */
export interface EdgeOpp {
  key: string; // propId|side
  e: EvalProp;
  side: Side;
  line: number;
  book: string;
  odds: number;
  edge: number;
  p: number; // fair probability of winning
  kelly: number; // fraction of bankroll (already multiplied by the user's Kelly fraction)
  altCount: number; // other lines for the same market/side that also clear the threshold
  label: string;
}

export interface PlayerEdges {
  playerId: string;
  e: EvalProp; // any eval for this player (for player/team/game info)
  opps: EdgeOpp[]; // best first
  best: EdgeOpp;
}

export function oppLabel(e: EvalProp, side: Side, line: number) {
  const s = e.market.binary ? (side === "over" ? "Yes" : "No") : `${side === "over" ? "O" : "U"} ${fmtLine(line)}`;
  return `${s} ${e.market.label}`;
}

/** All prop-sides whose best edge at `myBooks` is >= threshold. One per player/market/side (best line wins). */
export function findEdges(evals: EvalProp[], opts: { myBooks: string[]; threshold: number; includeAlts: boolean; kellyMult: number; games?: string[] }): EdgeOpp[] {
  const best = new Map<string, EdgeOpp>();
  const counts = new Map<string, number>();
  for (const e of evals) {
    if (!opts.includeAlts && e.prop.alt) continue;
    if (opts.games?.length && !opts.games.includes(e.game.id)) continue;
    for (const side of ["over", "under"] as Side[]) {
      let top: EdgeOpp | null = null;
      for (const b of e.books) {
        if (!opts.myBooks.includes(b.book)) continue;
        const edge = side === "over" ? b.edgeOver : b.edgeUnder;
        const odds = side === "over" ? b.over : b.under;
        const p = side === "over" ? b.pOver : b.pUnder;
        if (edge == null || odds == null || p == null || edge * 100 < opts.threshold) continue;
        if (!top || edge > top.edge) {
          top = {
            key: `${e.prop.id}|${side}|${b.line}`, e, side, line: b.line, book: b.book, odds, edge, p,
            kelly: kellyFraction(odds, p) * opts.kellyMult, altCount: 0, label: oppLabel(e, side, b.line),
          };
        }
      }
      if (!top) continue;
      const k = `${e.player.id}|${e.market.key}|${side}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
      const cur = best.get(k);
      if (!cur || top.edge > cur.edge) best.set(k, top);
    }
  }
  return [...best.entries()].map(([k, o]) => ({ ...o, altCount: (counts.get(k) ?? 1) - 1 })).sort((a, b) => b.edge - a.edge);
}

export function groupByPlayer(opps: EdgeOpp[]): PlayerEdges[] {
  const m = new Map<string, EdgeOpp[]>();
  for (const o of opps) {
    const id = o.e.player.id;
    if (!m.has(id)) m.set(id, []);
    m.get(id)!.push(o);
  }
  return [...m.entries()]
    .map(([playerId, list]) => {
      list.sort((a, b) => b.edge - a.edge);
      return { playerId, e: list[0].e, opps: list, best: list[0] };
    })
    .sort((a, b) => b.best.edge - a.best.edge);
}

/** Two opportunities lean the same way on a shared stat (e.g. U Points and U Pts+Reb) — effectively the same bet. */
export function overlaps(a: EdgeOpp, b: EdgeOpp): boolean {
  if (a.side !== b.side || a.e.player.id !== b.e.player.id || a.e.market.key === b.e.market.key) return false;
  const sa = marketStats(a.e.market), sb = marketStats(b.e.market);
  return sa.some((s) => sb.includes(s));
}

/** Groups of overlapping markets within one player's opportunities (size >= 2). */
export function overlapClusters(opps: EdgeOpp[]): EdgeOpp[][] {
  const seen = new Set<string>();
  const out: EdgeOpp[][] = [];
  for (const o of opps) {
    if (seen.has(o.key)) continue;
    const cluster = [o];
    seen.add(o.key);
    for (let i = 0; i < cluster.length; i++) {
      for (const x of opps) if (!seen.has(x.key) && overlaps(cluster[i], x)) { cluster.push(x); seen.add(x.key); }
    }
    if (cluster.length > 1) out.push(cluster);
  }
  return out;
}

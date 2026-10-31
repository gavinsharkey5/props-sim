import type { EvalProp } from "./evaluate";
import type { Filters } from "@/store/app";

export function applyFilters(evals: EvalProp[], f: Filters, market: string, games: string[], opts: { includeAlts?: boolean } = {}): EvalProp[] {
  const n = (s: string) => (s.trim() === "" ? null : Number(s));
  const lineMin = n(f.lineMin), lineMax = n(f.lineMax), oddsMin = n(f.oddsMin), oddsMax = n(f.oddsMax);
  const dvpMin = n(f.dvpMin), dvpMax = n(f.dvpMax), minEdge = n(f.minEdge);
  const alts = opts.includeAlts ?? f.includeAlts;
  return evals.filter((e) => {
    if (!alts && e.prop.alt) return false;
    if (market !== "all" && e.market.key !== market) return false;
    if (games.length && !games.includes(e.game.id)) return false;
    if (f.team && e.team.id !== f.team) return false;
    if (f.position && e.player.pos !== f.position) return false;
    if (lineMin != null && e.line < lineMin) return false;
    if (lineMax != null && e.line > lineMax) return false;
    const odds = e.side === "over" ? e.best.over?.odds : e.best.under?.odds;
    if (f.books.length) {
      const has = e.books.some((b) => f.books.includes(b.book) && b.line === e.line && (e.side === "over" ? b.over : b.under) != null);
      if (!has) return false;
    }
    if (oddsMin != null && (odds == null || odds < oddsMin)) return false;
    if (oddsMax != null && (odds == null || odds > oddsMax)) return false;
    if (f.minHit > 0) {
      const r = e.hit[f.hitWindow].rate;
      if (r == null || r * 100 < f.minHit) return false;
    }
    if (dvpMin != null && (e.dvpRank == null || e.dvpRank < dvpMin)) return false;
    if (dvpMax != null && (e.dvpRank == null || e.dvpRank > dvpMax)) return false;
    if (minEdge != null && (e.bestEdge == null || e.bestEdge.edge * 100 < minEdge)) return false;
    if (f.onlyProjected && e.projection == null) return false;
    return true;
  });
}

export function activeFilterCount(f: Filters): number {
  let c = 0;
  for (const k of ["team", "position", "lineMin", "lineMax", "oddsMin", "oddsMax", "dvpMin", "dvpMax", "minEdge"] as const) if (f[k]) c++;
  if (f.minHit > 0) c++;
  if (f.books.length) c++;
  if (f.side !== "auto") c++;
  if (f.includeAlts) c++;
  if (f.onlyProjected) c++;
  return c;
}

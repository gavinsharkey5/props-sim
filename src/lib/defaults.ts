import type { GameLog, Sport } from "./types";
import type { ProjectionSet } from "@/store/app";
import type { ResolvedProj } from "./projections";
import { STATS } from "./markets";

const cache = new WeakMap<object, Record<string, ResolvedProj>>();

/** The default when no projections are loaded: each player's average over his last 10 games. */
export function defaultProjections(slate: { logs: Record<string, GameLog[]>; players: Record<string, { pos: string }> }, sport: Sport): Record<string, ResolvedProj> {
  const had = cache.get(slate);
  if (had) return had;
  const out: Record<string, ResolvedProj> = {};
  for (const [id, p] of Object.entries(slate.players)) {
    const l10 = (slate.logs[id] ?? []).slice(-10);
    if (!l10.length) continue;
    const values: Record<string, number> = {};
    for (const { key } of STATS[sport]) {
      const v = +(l10.reduce((a, g) => a + (g.stats[key] ?? 0), 0) / l10.length).toFixed(2);
      if (v > 0) values[key] = v; // 0 = not projected, the same as in an uploaded file
    }
    if (!Object.keys(values).length) continue;
    const mins = l10.flatMap((g) => g.minutes ?? []);
    out[id] = { values, sds: {}, pos: p.pos, minutes: mins.length ? +(mins.reduce((a, m) => a + m, 0) / mins.length).toFixed(1) : undefined };
  }
  cache.set(slate, out);
  return out;
}

/** True for projections someone uploaded. Last-10 averages, or a blend of nothing else, are still the default. */
export function isOwnSet(id: string | null | undefined, sets: ProjectionSet[], depth = 0): boolean {
  const s = sets.find((x) => x.id === id);
  if (!s || depth > 3) return false;
  return s.blend?.length ? s.blend.some((b) => isOwnSet(b.setId, sets, depth + 1)) : !s.sample;
}

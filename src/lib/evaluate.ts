import { moneyOn, tooThin } from "./bookPrice";
import { posGroup, pricingPos } from "./positions";
import { MARKET_BY_KEY, defenseStats, marketStats, marketValue, type MarketDef } from "./markets";
import { buildModel, noPushProbs, type PropModel, type SimSettings } from "./sim";
import { edgeFromProb, noVig, probToAmerican, kellyFraction } from "./odds";
import type { BookPrice, Game, GameLog, Player, Prop, Sport, Team } from "./types";
import type { SlateBase } from "./data/provider";
import type { ResolvedProj } from "./projections";
import type { FairSource, HitWindow } from "@/store/app";

export type Side = "over" | "under";

export interface EvalBook extends BookPrice {
  pOver?: number; // fair (no-push) probability used for edges
  pUnder?: number;
  fairOver?: number;
  fairUnder?: number;
  edgeOver?: number;
  edgeUnder?: number;
}

export interface Hit { hits: number; n: number; rate: number | null }

export interface BestPrice { book: string; odds: number; money?: number /* dollars available, on prediction markets that say */ }

export interface EvalProp {
  prop: Prop;
  player: Player;
  team: Team;
  opp: Team;
  game: Game;
  market: MarketDef;
  side: Side;
  line: number;
  projection?: number; // market mean
  projMinutes?: number; // projected minutes/snaps from the projection file
  model?: PropModel | null;
  books: EvalBook[];
  best: { over?: BestPrice; under?: BestPrice };
  fair?: { pOver: number; pUnder: number; over: number; under: number; source: FairSource | "sharp-only" | "proj-only" };
  bestEdge?: { book: string; side: Side; edge: number; odds: number; kelly: number };
  sideEdge?: { book: string; edge: number; odds: number }; // best edge on displayed side
  hit: Record<HitWindow, Hit>;
  overHit: Record<"l10" | "season" | "h2h", Hit>; // the same games counted for the over, whichever side is suggested
  last10: { v: number; hit: boolean }[];
  last20: number[];
  vsOpp: number[]; // loaded games against today's opponent: this season and last
  avgL10: number | null;
  dvpRank: number | null;
  dvpFavor: number | null; // 0..1, side-adjusted (1 = best matchup)
  grade: string;
  gradeScore: number;
  watchKey: string;
}

export interface EvalOptions {
  projections: Record<string, ResolvedProj>;
  overrides: Record<string, number>;
  sim: SimSettings;
  fairSource: FairSource;
  projWeight: number;
  sharpBooks: string[];
  forcedSide?: Side | "auto";
  kellyFraction: number;
}

export function hitRate(values: number[], line: number, side: Side): Hit {
  if (!values.length) return { hits: 0, n: 0, rate: null };
  const hits = values.filter((v) => (side === "over" ? v > line : v < line)).length;
  return { hits, n: values.length, rate: hits / values.length };
}

export function marketSeries(logs: GameLog[], m: MarketDef): number[] {
  return logs.map((g) => marketValue(m, g.stats));
}

const GRADES: [number, string][] = [[0.78, "A+"], [0.7, "A"], [0.64, "A-"], [0.59, "B+"], [0.55, "B"], [0.51, "B-"], [0.47, "C+"], [0.43, "C"], [0.39, "C-"], [0.33, "D"], [0, "F"]];
export function gradeFor(score: number): string {
  return GRADES.find(([t]) => score >= t)![1];
}

export function dvpRankFor(slate: SlateBase, oppId: string, pos: string, m: MarketDef): number | null {
  const stats = defenseStats(m);
  const table = slate.dvp[oppId]?.[pos] ?? slate.dvp[oppId]?.[posGroup(slate.sport, pos) ?? ""];
  if (!table || !stats.length) return null;
  const ranks = stats.map((k) => table[k]).filter((x): x is number => x != null);
  if (!ranks.length) return null;
  return Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length);
}

/** Projection mean for the market (sum of components / P(yes) for binaries), with manual override. */
function marketMeans(m: MarketDef, proj: ResolvedProj | undefined, override: number | undefined) {
  if (!proj) return null;
  const stats = marketStats(m);
  const means: Record<string, number | undefined> = {};
  for (const k of stats) means[k] = proj.values[k];
  // receiving yards are priced with the receptions projection (chance of no catch)
  if (stats.includes("rec_yds") && !stats.includes("rec") && proj.values.rec != null) means.rec = proj.values.rec;
  // passing yards are priced from completions x yards per completion
  if (stats.includes("pass_yds") && !stats.includes("pass_cmp") && proj.values.pass_cmp != null) means.pass_cmp = proj.values.pass_cmp;
  // rushing yards are priced with the rush attempts projection (chance of no carry)
  if (stats.includes("rush_yds") && !stats.includes("rush_att") && proj.values.rush_att != null) means.rush_att = proj.values.rush_att;
  if (override != null && m.model.type !== "none") {
    const cur = stats.reduce((a, k) => a + (means[k] ?? 0), 0);
    if (m.model.type === "single" || m.model.type === "sum" || m.model.type === "atLeast") {
      if (cur > 0) {
        for (const k of stats) if (means[k] != null) means[k] = means[k]! * (override / cur);
      } else if (stats.length === 1) {
        means[stats[0]] = override;
      }
    }
  }
  return { means, sds: proj.sds };
}

function sharpProb(books: BookPrice[], line: number, sharp: string[]): number | null {
  const ps: number[] = [];
  for (const b of books) {
    if (!sharp.includes(b.book) || b.line !== line || b.over == null || b.under == null) continue;
    ps.push(noVig(b.over, b.under)[0]);
  }
  if (!ps.length) return null;
  return ps.reduce((a, b) => a + b, 0) / ps.length;
}

export function evaluateProp(slate: SlateBase, prop: Prop, opts: EvalOptions): EvalProp | null {
  const player = slate.players[prop.playerId];
  const market = MARKET_BY_KEY[prop.market];
  const game = slate.games.find((g) => g.id === prop.gameId);
  if (!player || !market || !game) return null;
  const team = slate.teams[player.teamId];
  const opp = slate.teams[game.homeId === player.teamId ? game.awayId : game.homeId];
  const sport = slate.sport as Sport;
  const watchKey = `${player.id}:${market.key}`;

  // ---- projection model ----
  const mm = marketMeans(market, opts.projections[player.id], opts.overrides[watchKey]);
  const pr = opts.projections[player.id];
  const ddtd = market.model.type === "multiDouble" ? pr?.values[market.key] : undefined;
  const model: PropModel | null =
    ddtd != null
      ? { mean: ddtd, at: () => ({ over: ddtd, under: 1 - ddtd, push: 0 }), hist: () => [{ x: 0, p: 1 - ddtd }, { x: 1, p: ddtd }] }
      : mm ? buildModel(sport, market, mm.means, mm.sds, opts.sim, player.id, pricingPos(sport, player.pos, pr?.pos, player.name)) : null;
  const projection = model ? (market.binary ? model.at(0.5).over : model.mean) : undefined;

  // ---- per-book fair probs & edges ----
  const lineCache = new Map<number, { over: number; under: number } | null>();
  const fairAt = (line: number) => {
    if (lineCache.has(line)) return lineCache.get(line)!;
    const pm = model ? noPushProbs(model.at(line)) : null;
    const ps = opts.fairSource !== "proj" || !pm ? sharpProb(prop.books, line, opts.sharpBooks) : null;
    let pOver: number | null = null;
    if (opts.fairSource === "proj") pOver = pm ? pm.over : null;
    else if (opts.fairSource === "sharp") pOver = ps;
    else pOver = pm && ps != null ? opts.projWeight * pm.over + (1 - opts.projWeight) * ps : pm ? pm.over : ps;
    const r = pOver == null ? null : { over: pOver, under: 1 - pOver };
    lineCache.set(line, r);
    return r;
  };

  const books: EvalBook[] = prop.books.map((b) => {
    const f = fairAt(b.line);
    if (!f) return { ...b };
    return {
      ...b,
      pOver: f.over, pUnder: f.under,
      fairOver: probToAmerican(f.over), fairUnder: probToAmerican(f.under),
      edgeOver: b.over != null ? edgeFromProb(b.over, f.over) : undefined,
      edgeUnder: b.under != null ? edgeFromProb(b.under, f.under) : undefined,
    };
  });

  const atLine = books.filter((b) => b.line === prop.line);
  const best: EvalProp["best"] = {}; // prices without enough money behind them don't count here or in any edge below
  for (const b of atLine) {
    if (b.over != null && !tooThin(b, "over") && (!best.over || b.over > best.over.odds)) best.over = { book: b.book, odds: b.over, money: moneyOn(b, "over") ?? undefined };
    if (b.under != null && !tooThin(b, "under") && (!best.under || b.under > best.under.odds)) best.under = { book: b.book, odds: b.under, money: moneyOn(b, "under") ?? undefined };
  }
  let bestEdge: EvalProp["bestEdge"];
  for (const b of books) {
    for (const side of ["over", "under"] as Side[]) {
      const e = side === "over" ? b.edgeOver : b.edgeUnder;
      const o = side === "over" ? b.over : b.under;
      const p = side === "over" ? b.pOver : b.pUnder;
      if (e == null || o == null || p == null || tooThin(b, side)) continue;
      if (!bestEdge || e > bestEdge.edge) bestEdge = { book: b.book, side, edge: e, odds: o, kelly: kellyFraction(o, p) * opts.kellyFraction };
    }
  }
  const fl = fairAt(prop.line);
  const fair = fl ? { pOver: fl.over, pUnder: fl.under, over: probToAmerican(fl.over), under: probToAmerican(fl.under), source: opts.fairSource } : undefined;

  // ---- history ----
  const logs = slate.logs[player.id] ?? [];
  const series = marketSeries(logs, market);
  const seasonVals = series.filter((_, i) => logs[i].season === slate.currentSeason);
  const h2hVals = series.filter((_, i) => logs[i].oppId === opp.id);

  // ---- side ----
  let side: Side;
  const canUnder = atLine.some((b) => b.under != null && !tooThin(b, "under"));
  if (opts.forcedSide && opts.forcedSide !== "auto") side = opts.forcedSide;
  else if (!canUnder) side = "over";
  else if (bestEdge && fair) {
    const eo = Math.max(-1, ...books.filter((b) => b.line === prop.line).map((b) => (tooThin(b, "over") ? -1 : b.edgeOver ?? -1)));
    const eu = Math.max(-1, ...books.filter((b) => b.line === prop.line).map((b) => (tooThin(b, "under") ? -1 : b.edgeUnder ?? -1)));
    side = eu > eo ? "under" : "over";
  } else {
    const l10 = series.slice(-10);
    side = (hitRate(l10, prop.line, "over").rate ?? 0.5) >= (hitRate(l10, prop.line, "under").rate ?? 0.5) ? "over" : "under";
  }

  const hit: Record<HitWindow, Hit> = {
    l5: hitRate(series.slice(-5), prop.line, side),
    l10: hitRate(series.slice(-10), prop.line, side),
    l20: hitRate(series.slice(-20), prop.line, side),
    season: hitRate(seasonVals, prop.line, side),
    h2h: hitRate(h2hVals, prop.line, side),
  };
  const overHit = side === "over" ? hit : { l10: hitRate(series.slice(-10), prop.line, "over"), season: hitRate(seasonVals, prop.line, "over"), h2h: hitRate(h2hVals, prop.line, "over") };
  const last10 = series.slice(-10).map((v) => ({ v, hit: side === "over" ? v > prop.line : v < prop.line }));
  const avgL10 = last10.length ? last10.reduce((a, b) => a + b.v, 0) / last10.length : null;

  const dvpRank = dvpRankFor(slate, opp.id, player.pos, market);
  const soft = dvpRank != null ? dvpRank / slate.dvpTeams : null;
  const dvpFavor = soft == null ? null : side === "over" ? soft : 1 - soft;
  const gradeScore =
    0.45 * (dvpFavor ?? 0.5) + 0.3 * (hit.l10.rate ?? 0.5) + 0.15 * (hit.season.rate ?? hit.l20.rate ?? 0.5) + 0.1 * (hit.h2h.rate ?? 0.5);

  const sideBooks = books.filter((b) => (side === "over" ? b.edgeOver : b.edgeUnder) != null && !tooThin(b, side));
  let sideEdge: EvalProp["sideEdge"];
  for (const b of sideBooks) {
    const e = (side === "over" ? b.edgeOver : b.edgeUnder)!;
    const o = (side === "over" ? b.over : b.under)!;
    if (b.line !== prop.line) continue;
    if (!sideEdge || e > sideEdge.edge) sideEdge = { book: b.book, edge: e, odds: o };
  }

  return {
    prop, player, team, opp, game, market, side, line: prop.line, projection, projMinutes: pr?.minutes, model, books, best, fair, bestEdge, sideEdge,
    hit, overHit, last10, last20: series.slice(-20), vsOpp: h2hVals, avgL10, dvpRank, dvpFavor, grade: gradeFor(gradeScore), gradeScore, watchKey,
  };
}

/** Defensive players (tackles, sacks and the like) are left out everywhere. */
const DEFENSE = /^(LB|ILB|OLB|MLB|DB|CB|S|SS|FS|DL|DE|DT|NT|EDGE|DEF)$/i;
export const isDefense = (pos?: string) => !!pos && DEFENSE.test(pos.trim());

export function evaluateAll(slate: SlateBase, props: Prop[], opts: EvalOptions): EvalProp[] {
  const out: EvalProp[] = [];
  for (const p of props) {
    if (isDefense(slate.players[p.playerId]?.pos)) continue;
    const e = evaluateProp(slate, p, opts);
    if (e) out.push(e);
  }
  return out;
}

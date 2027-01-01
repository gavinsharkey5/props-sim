import type { AppState, ProjectionRow, ProjectionSet } from "@/store/app";
import type { SlateBase } from "./data/provider";
import { countBetFilters, NO_BET, passesBet, type BetFilters } from "./betFilters";
import { evaluateAll, type EvalProp } from "./evaluate";
import { ALT_RUNGS, collectPlays, type Play } from "./plays";
import type { PlayerChange, ProjectionChanges } from "./projectionChanges";
import type { ResolvedProj } from "./projections";
import { hasStarList, isStar } from "./stars";
import type { Prop, Sport } from "./types";

export interface PlaysPrefs {
  sport: Sport; myBooks: string[]; floorPct: number; atdPct: number; defPct: number; minLiquidity: number; minOdds: number | null; maxOdds: number | null;
  agree: boolean; bet: BetFilters; alts: boolean; altMax: number; altStars: boolean; myStars: string[];
}

/** The Plays page's saved choices. Its search box, game boxes and market menu only narrow the view, so they aren't here. */
export function playsPrefs(s: Pick<AppState, "grid" | "edgePrefs" | "settings">, sport: Sport): PlaysPrefs {
  const { grid: g, edgePrefs: e } = s;
  const hidden = g.pvHiddenBooksBy?.[sport] ?? g.pvHiddenBooks ?? [];
  return {
    sport, myBooks: s.settings.myBooks.filter((b) => !hidden.includes(b)), floorPct: e.threshold, atdPct: e.atdThreshold ?? 0.5, defPct: e.defThreshold ?? 20, minLiquidity: e.minLiquidity ?? 10,
    minOdds: g.pvMinOdds ?? null, maxOdds: g.pvMaxOdds ?? null, agree: g.playsAgree ?? false, bet: g.pvBet ?? NO_BET,
    alts: g.playsAlts ?? true, altMax: g.playsAltMax ?? 400, altStars: !!g.playsAltStars && hasStarList(sport), myStars: g.pvStars ?? [],
  };
}

type Options = Parameters<typeof collectPlays>[1];
/** What the Plays page lists: its main lines, and its alt lines (null when they're switched off). */
export function playsOptions(p: PlaysPrefs): { main: Options; alt: Options | null } {
  const base = {
    myBooks: p.myBooks, floor: p.floorPct / 100, defFloor: p.defPct / 100, alts: false, ownLines: true, minOdds: p.minOdds, maxOdds: p.maxOdds, minLiquidity: p.minLiquidity, requireAgree: p.agree,
    keep: countBetFilters(p.bet, p.sport) ? ((e, side, line) => passesBet(e, side, line, p.bet)) as Options["keep"] : undefined,
  };
  return {
    main: { ...base, atdFloor: p.sport !== "NBA" ? p.atdPct / 100 : null },
    alt: p.alts ? { ...base, altsOnly: true, lineMax: p.altMax, maxRungs: ALT_RUNGS[p.sport], overStars: p.altStars ? (name, id) => isStar(p.sport, name) || p.myStars.includes(id) : undefined } : null,
  };
}

/** Is this Chris Wecht's touchdown file? Either the name says so, or touchdowns are all it projects (his sheet has nothing else). */
export function isTdFile(set: Pick<ProjectionSet, "name" | "fileName" | "rows" | "blend"> | undefined): boolean {
  if (!set || set.blend?.length) return false;
  if (/wecht/i.test(`${set.name} ${set.fileName ?? ""}`)) return true;
  const stats = new Set(set.rows.flatMap((r) => Object.keys(r.values).filter((k) => r.values[k] > 0)));
  return stats.size > 0 && [...stats].every((k) => k === "rush_td" || k === "rec_td");
}

/**
 * Anytime TD "Yes" bets under the Anytime TD minimum edge, negative ones included, best first: what the Plays page adds while a touchdown file is in use (see isTdFile).
 * Same books, liquidity and filters as the list. Only for looking: they never count as plays, so nothing else uses them.
 */
export function atdBelowFloor(evals: EvalProp[], main: Options): Play[] {
  const floor = main.atdFloor;
  if (floor == null) return []; // no touchdowns in this sport
  return collectPlays(evals.filter((e) => e.market.key === "anytime_td"), { ...main, atdFloor: -Infinity }).filter((pl) => pl.edge < floor);
}

export type PlaysGroupBy = NonNullable<AppState["grid"]["playsGroupBy"]>;
/**
 * The list split by game, by the book with the best price, or by start time. Plays keep their order inside each section.
 * Games and times run earliest first; books run from the most plays to the fewest. (Markets have their own fixed order on the page.)
 */
export function splitPlays(list: Play[], by: Exclude<PlaysGroupBy, "market">): { key: string; plays: Play[] }[] {
  const start = (pl: Play) => Date.parse(pl.e.game.start);
  const m = new Map<string, Play[]>();
  for (const pl of list) {
    const k = `${by}:${by === "game" ? pl.e.game.id : by === "book" ? pl.books[0].book : start(pl)}`;
    const l = m.get(k);
    if (l) l.push(pl); else m.set(k, [pl]);
  }
  return [...m].map(([key, plays]) => ({ key, plays }))
    .sort((a, b) => (by === "book" ? b.plays.length - a.plays.length : start(a.plays[0]) - start(b.plays[0])) || a.key.localeCompare(b.key));
}

/** Marks the changed players who had a bet on Plays with the old numbers, have one with the new, or both, and lists them first in their game. Both use today's current prices. */
export function markPlays(c: ProjectionChanges, before: ProjectionRow[], after: ProjectionRow[], slate: SlateBase, props: Prop[], app: Pick<AppState, "grid" | "edgePrefs" | "settings" | "overrides" | "filters">): ProjectionChanges {
  const ids = new Set(c.games.flatMap((g) => g.players.flatMap((p) => p.playerId ?? [])));
  if (!ids.size) return c;
  const own = props.filter((p) => ids.has(p.playerId)); // only the players listed, so it's quick
  const { settings: s } = app, o = playsOptions(playsPrefs(app, slate.sport));
  const on = (rows: ProjectionRow[]) => {
    const projections: Record<string, ResolvedProj> = {};
    for (const r of rows) if (r.playerId && ids.has(r.playerId)) projections[r.playerId] = { values: r.values, sds: r.sds, minutes: r.minutes, pos: r.pos };
    const evals = evaluateAll(slate, own, { projections, overrides: app.overrides, sim: s.sim, fairSource: s.fairSource, projWeight: s.projWeight, sharpBooks: s.sharpBooks, forcedSide: app.filters.side, kellyFraction: s.kellyFraction })
      .filter((e) => e.game.status === "pregame");
    return new Set([...collectPlays(evals, o.main), ...(o.alt ? collectPlays(evals, o.alt) : [])].map((pl) => pl.e.player.id));
  };
  const was = on(before), is = on(after);
  const mark = (id?: string | null): PlayerChange["plays"] => (!id ? undefined : was.has(id) ? (is.has(id) ? "on" : "off") : is.has(id) ? "new" : undefined);
  return { ...c, games: c.games.map((g) => ({ ...g, players: g.players.map((p) => ({ ...p, plays: mark(p.playerId) })).sort((a, b) => Number(!!b.plays) - Number(!!a.plays)) })) };
}

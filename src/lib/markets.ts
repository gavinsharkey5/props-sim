import type { Sport } from "./types";
import type { DistKind } from "./dist";

/**
 * Base stat keys. Projections are uploaded against these; markets are built from them.
 */
export interface DispSlope { G: number; F: number; C: number; cap: number }

interface ByPos { G: number; F: number; C: number }
/**
 * NBA points and points combos: a curve less lopsided than negative binomial, on the projection itself (no shift).
 * variance = disp x mean, skew = k x sqrt(disp / mean), both by position.
 */
export interface SkewShape { disp: ByPos; k: ByPos }

export interface StatDef {
  key: string;
  label: string;
  dist: DistKind; // default distribution
  cv: number; // default sd = max(minSd, cv * mean)
  minSd: number;
  disp?: number; // if set: variance = disp × mean (overrides cv/minSd)
  sdK?: number; // if set: sd = sdK × mean^sdPow (fitted to Unabated fair odds)
  sdPow?: number;
  /** NBA: variance = disp x mean by position group (guard / forward / center); overrides disp */
  dispByPos?: { G: number; F: number; C: number; centerHybrids?: boolean }; // centerHybrids: C-F / F-C priced as C instead of the average
  /** NBA: added to dispByPos for each 1.0 of projection, up to a projection of `cap` */
  dispSlope?: DispSlope;
  /** added to the projection before pricing (Unabated prices points as if the mean were ~0.2 higher); the shown projection is unchanged */
  shift?: number;
  /** used for the stat's own market; disp and shift above still price double-doubles and custom spreads */
  skew?: SkewShape;
}

const NBA_STATS: StatDef[] = [
  { key: "pts", label: "Points", dist: "negbin", cv: 0.38, minSd: 3, disp: 2.51, shift: 0.2, skew: { disp: { G: 2.508, F: 2.495, C: 2.419 }, k: { G: 1.116, F: 1.116, C: 1.116 } } }, // skew: Dec 26-27, 451 lines. Earlier shape: Unabated audit Dec 16: 31 lines within 0.4%
  { key: "reb", label: "Rebounds", dist: "negbin", cv: 0.45, minSd: 1.5, disp: 1.7, dispByPos: { G: 1.47, F: 1.76, C: 2.05 } }, // by position, fitted to Unabated (Dec 16 and Dec 26)
  { key: "ast", label: "Assists", dist: "negbin", cv: 0.5, minSd: 1.2, disp: 1.13 }, // audit Dec 16: 20 lines within 0.3%
  { key: "fg3m", label: "3-Pointers Made", dist: "negbin", cv: 0, minSd: 0, disp: 1.2, dispByPos: { G: 1.291, F: 1.262, C: 1.211 }, dispSlope: { G: -0.046, F: -0.046, C: -0.046, cap: 2.5 } }, // Dec 26: 79 lines; spread narrows as the projection rises
  { key: "stl", label: "Steals", dist: "negbin", cv: 0, minSd: 0, disp: 1.12, dispByPos: { G: 1.12, F: 1.12, C: 1, centerHybrids: true } }, // audit Dec 16-17: centers (and C-F / F-C) are plain Poisson
  { key: "blk", label: "Blocks", dist: "negbin", cv: 0, minSd: 0, disp: 1.15, dispByPos: { G: 1.046, F: 1.071, C: 1.258 }, dispSlope: { G: 0.069, F: 0.117, C: -0.035, cap: 1.6 } }, // Dec 26: 54 lines
  { key: "tov", label: "Turnovers", dist: "poisson", cv: 0, minSd: 0 },
  { key: "fga", label: "Field Goal Attempts", dist: "normal", cv: 0.3, minSd: 2 },
  { key: "fg3a", label: "3-Point Attempts", dist: "negbin", cv: 0.38, minSd: 1 },
  { key: "ftm", label: "Free Throws Made", dist: "negbin", cv: 0.6, minSd: 1 },
  { key: "q1pts", label: "1Q Points", dist: "negbin", cv: 0.55, minSd: 1.5 },
  { key: "q1reb", label: "1Q Rebounds", dist: "poisson", cv: 0, minSd: 0 },
  { key: "q1ast", label: "1Q Assists", dist: "poisson", cv: 0, minSd: 0 },
];

const FB_STATS: StatDef[] = [
  { key: "pass_yds", label: "Passing Yards", dist: "gamma", cv: 0.24, minSd: 25, sdK: 6.97, sdPow: 0.35 },
  { key: "pass_td", label: "Passing TDs", dist: "poisson", cv: 0, minSd: 0 },
  { key: "pass_att", label: "Pass Attempts", dist: "normal", cv: 0.17, minSd: 3 },
  { key: "pass_cmp", label: "Completions", dist: "negbin", cv: 0.2, minSd: 2.5, disp: 1.45 },
  { key: "pass_int", label: "Interceptions", dist: "poisson", cv: 0, minSd: 0 },
  { key: "pass_long", label: "Longest Completion", dist: "gamma", cv: 0.35, minSd: 6 },
  { key: "rush_yds", label: "Rushing Yards", dist: "gamma", cv: 0.5, minSd: 8, sdK: 3.02, sdPow: 0.55 },
  { key: "rush_att", label: "Rush Attempts", dist: "poisson", cv: 0.3, minSd: 1.5 },
  { key: "rush_long", label: "Longest Rush", dist: "gamma", cv: 0.55, minSd: 4 },
  { key: "rec_yds", label: "Receiving Yards", dist: "gamma", cv: 0.55, minSd: 8, sdK: 2.95, sdPow: 0.6 },
  { key: "rec", label: "Receptions", dist: "poisson", cv: 0.42, minSd: 1 },
  { key: "rec_long", label: "Longest Reception", dist: "gamma", cv: 0.55, minSd: 5 },
  { key: "rush_td", label: "Rushing TDs", dist: "poisson", cv: 0, minSd: 0 },
  { key: "rec_td", label: "Receiving TDs", dist: "poisson", cv: 0, minSd: 0 },
  { key: "kick_pts", label: "Kicking Points", dist: "negbin", cv: 0.45, minSd: 2 },
  { key: "fgm", label: "Field Goals Made", dist: "poisson", cv: 0, minSd: 0 },
  { key: "tkl_ast", label: "Tackles+Assists", dist: "negbin", cv: 0.4, minSd: 1.5 },
  { key: "sacks", label: "Sacks", dist: "poisson", cv: 0, minSd: 0 },
];

export const STATS: Record<Sport, StatDef[]> = { NBA: NBA_STATS, NFL: FB_STATS, CFB: FB_STATS };

/**
 * Combo markets modelled directly as one negative-binomial stat on the summed projection
 * (variance = disp x mean), which is how Unabated's fair odds behave. Combos without an entry
 * are simulated from their components (Monte Carlo with correlation).
 */
/** `shift` is added to the summed projection before pricing (Unabated prices PRA as if the mean were slightly higher). */
export const COMBOS: Record<Sport, { key: string; label: string; disp: number; shift?: number; dispByPos?: { G: number; F: number; C: number }; skew?: SkewShape }[]> = {
  NBA: [
    // fitted to Unabated's fair odds (Dec 15-16 audit screenshots); combos with points carry a small projection shift
    { key: "pa", label: "Pts+Ast", disp: 2.33, shift: 0.14, skew: { disp: { G: 2.349, F: 2.352, C: 2.281 }, k: { G: 1.202, F: 1.202, C: 1.202 } } }, // skew: Dec 26-27, 339 lines. Earlier shape: 23 lines within 0.3%
    { key: "pr", label: "Pts+Reb", disp: 2.73, shift: 0.16, dispByPos: { G: 2.63, F: 2.69, C: 2.93 }, skew: { disp: { G: 2.611, F: 2.693, C: 2.94 }, k: { G: 1.214, F: 1.271, C: 1.364 } } }, // skew: Dec 26-27, 356 lines. Earlier shape: by position, fitted to Unabated (Dec 16 and Dec 26)
    { key: "pra", label: "Pts+Reb+Ast", disp: 2.55, shift: 0.12, dispByPos: { G: 2.44, F: 2.54, C: 2.78 }, skew: { disp: { G: 2.415, F: 2.569, C: 2.777 }, k: { G: 1.268, F: 1.308, C: 1.462 } } }, // skew: Dec 26-27, 397 lines. Earlier shape: 43 lines within 0.6%
    { key: "ra", label: "Reb+Ast", disp: 1.7, dispByPos: { G: 1.61, F: 1.78, C: 2.12 } }, // Dec 16 and Dec 26
    { key: "sb", label: "Stl+Blk", disp: 1.15 },
  ],
  NFL: [],
  CFB: [],
};

export type MarketModel =
  | { type: "single"; stat: string }
  | { type: "sum"; stats: string[] } // combo stats via Monte Carlo
  | { type: "atLeast"; stats: string[]; k: number } // Poisson P(sum >= k), e.g. anytime TD
  | { type: "multiDouble"; stats: string[]; need: number } // double-double / triple-double via MC
  | { type: "none" }; // no projection model (first basket, first TD)

export interface MarketDef {
  key: string;
  label: string;
  short: string;
  sport: Sport[];
  model: MarketModel;
  /** yes/no market (no line; "over" = yes) */
  binary?: boolean;
  positions?: string[]; // which positions typically have this market (mock data)
}

const NBA_ALL = ["PG", "SG", "SF", "PF", "C"];
const NBA = (key: string, label: string, short: string, model: MarketModel, extra: Partial<MarketDef> = {}): MarketDef => ({
  key, label, short, sport: ["NBA"], model, positions: NBA_ALL, ...extra,
});
const FB = (key: string, label: string, short: string, model: MarketModel, positions: string[], extra: Partial<MarketDef> = {}): MarketDef => ({
  key, label, short, sport: ["NFL", "CFB"], model, positions, ...extra,
});
const s = (stat: string): MarketModel => ({ type: "single", stat });
const sum = (...stats: string[]): MarketModel => ({ type: "sum", stats });

export const MARKETS: MarketDef[] = [
  NBA("pts", "Points", "PTS", s("pts")),
  NBA("reb", "Rebounds", "REB", s("reb")),
  NBA("ast", "Assists", "AST", s("ast")),
  NBA("fg3m", "3-Pointers Made", "3PM", s("fg3m")),
  NBA("pa", "Pts+Ast", "PA", sum("pts", "ast")),
  NBA("pra", "Pts+Reb+Ast", "PRA", sum("pts", "reb", "ast")),
  NBA("pr", "Pts+Reb", "PR", sum("pts", "reb")),
  NBA("ra", "Reb+Ast", "RA", sum("reb", "ast")),
  NBA("stl", "Steals", "STL", s("stl")),
  NBA("blk", "Blocks", "BLK", s("blk")),
  NBA("sb", "Stl+Blk", "S+B", sum("stl", "blk")),
  NBA("tov", "Turnovers", "TOV", s("tov")),
  NBA("fga", "Field Goal Attempts", "FGA", s("fga")),
  NBA("fg3a", "3-Point Attempts", "3PA", s("fg3a")),
  NBA("ftm", "Free Throws Made", "FTM", s("ftm")),
  NBA("dd", "Double-Double", "DD", { type: "multiDouble", stats: ["pts", "reb", "ast"], need: 2 }, { binary: true }),
  NBA("td", "Triple-Double", "TD", { type: "multiDouble", stats: ["pts", "reb", "ast"], need: 3 }, { binary: true }),
  NBA("q1pts", "1Q Points", "1Q PTS", s("q1pts")),
  NBA("q1reb", "1Q Rebounds", "1Q REB", s("q1reb")),
  NBA("q1ast", "1Q Assists", "1Q AST", s("q1ast")),
  NBA("first_basket", "First Basket", "1st BKT", { type: "none" }, { binary: true }),

  FB("pass_yds", "Passing Yards", "PASS YDS", s("pass_yds"), ["QB"]),
  FB("pass_td", "Passing TDs", "PASS TD", s("pass_td"), ["QB"]),
  FB("pass_att", "Pass Attempts", "ATT", s("pass_att"), ["QB"]),
  FB("pass_cmp", "Completions", "CMP", s("pass_cmp"), ["QB"]),
  FB("pass_int", "Interceptions", "INT", s("pass_int"), ["QB"]),
  FB("pass_long", "Longest Completion", "LNG CMP", s("pass_long"), ["QB"]),
  FB("rush_yds", "Rushing Yards", "RUSH YDS", s("rush_yds"), ["QB", "RB"]),
  FB("rush_att", "Rush Attempts", "RUSH ATT", s("rush_att"), ["QB", "RB"]),
  FB("rush_long", "Longest Rush", "LNG RUSH", s("rush_long"), ["RB"]),
  FB("rec_yds", "Receiving Yards", "REC YDS", s("rec_yds"), ["RB", "WR", "TE"]),
  FB("rec", "Receptions", "REC", s("rec"), ["RB", "WR", "TE"]),
  FB("rec_long", "Longest Reception", "LNG REC", s("rec_long"), ["WR", "TE"]),
  FB("rush_rec_yds", "Rush+Rec Yards", "R+R YDS", sum("rush_yds", "rec_yds"), ["RB", "WR"]),
  FB("pass_rush_yds", "Pass+Rush Yards", "P+R YDS", sum("pass_yds", "rush_yds"), ["QB"]),
  FB("anytime_td", "Anytime TD", "ATD", { type: "atLeast", stats: ["rush_td", "rec_td"], k: 1 }, ["QB", "RB", "WR", "TE"], { binary: true }),
  FB("first_td", "First TD", "1st TD", { type: "none" }, ["RB", "WR", "TE"], { binary: true }),
  FB("two_td", "2+ TDs", "2+ TD", { type: "atLeast", stats: ["rush_td", "rec_td"], k: 2 }, ["RB", "WR", "TE"], { binary: true }),
  FB("kick_pts", "Kicking Points", "KICK PTS", s("kick_pts"), ["K"]),
  FB("fgm", "Field Goals Made", "FGM", s("fgm"), ["K"]),
];

export const MARKET_BY_KEY: Record<string, MarketDef> = Object.fromEntries(MARKETS.map((m) => [m.key, m]));

/** Markets kept off the site for a sport: Unabated can't sim these, so their edges can't be checked. */
export const HIDDEN_MARKETS: Partial<Record<Sport, string[]>> = {
  NFL: ["pass_att", "rush_rec_yds", "pass_rush_yds"],
};

export const isHiddenMarket = (sport: Sport, key: string): boolean => HIDDEN_MARKETS[sport]?.includes(key) ?? false;

/** The NFL markets Player Cards lists on its own. The rest wait behind "Include Unverified Markets". */
const CARD_MARKETS = ["pass_cmp", "pass_yds", "rush_att", "rush_yds", "rec", "rec_yds", "anytime_td"];

/** Whether Player Cards lists a market without "Include Unverified Markets". Every CFB and NBA market is. */
export const isCardMarket = (sport: Sport, key: string): boolean => sport !== "NFL" || CARD_MARKETS.includes(key);

/** The only NFL markets the parlay builder lists for now. Other sports list everything. */
const BUILD_MARKETS = ["pass_cmp", "pass_yds", "rush_yds", "rec", "rec_yds", "anytime_td"];
export const isBuildMarket = (sport: Sport, key: string): boolean => sport !== "NFL" || BUILD_MARKETS.includes(key);

/** The site's market order, with receiving first for receivers. */
export const marketOrder = (key: string, pos: string) => MARKETS.findIndex((m) => m.key === key) - ((pos === "WR" || pos === "TE") && key.startsWith("rec") ? 1000 : 0);

export function marketsFor(sport: Sport): MarketDef[] {
  return MARKETS.filter((m) => m.sport.includes(sport) && !isHiddenMarket(sport, m.key));
}

/** Stat value of a market from a game log's stats (for hit rates / charts). */
export function marketValue(m: MarketDef, stats: Record<string, number>): number {
  const g = (k: string) => stats[k] ?? 0;
  switch (m.model.type) {
    case "single": return g(m.model.stat);
    case "sum": return m.model.stats.reduce((a, k) => a + g(k), 0);
    case "atLeast": return m.model.stats.reduce((a, k) => a + g(k), 0) >= m.model.k ? 1 : 0;
    case "multiDouble": {
      const need = m.model.need;
      return m.model.stats.filter((k) => g(k) >= 10).length >= need ? 1 : 0;
    }
    case "none": return g(m.key);
  }
}

/** Stat keys a market's projection depends on. */
export function marketStats(m: MarketDef): string[] {
  switch (m.model.type) {
    case "single": return [m.model.stat];
    case "sum": case "atLeast": case "multiDouble": return m.model.stats;
    case "none": return [];
  }
}

const TD_MARKETS = new Set(["anytime_td", "first_td", "two_td"]);

/** Stats that rank a defense for a market. Touchdown markets use total TDs, not separate rushing and receiving ranks. */
export function defenseStats(m: MarketDef): string[] {
  return TD_MARKETS.has(m.key) ? ["td"] : marketStats(m);
}

/** Market groups for the Market dropdown and Bet Types menu. */
export const MARKET_GROUPS: Record<"NBA" | "FB", { label: string; keys: string[] }[]> = {
  FB: [
    { label: "Passing", keys: ["pass_yds", "pass_cmp", "pass_att", "pass_td", "pass_int", "pass_long"] },
    { label: "Receiving", keys: ["rec_yds", "rec", "rec_long"] },
    { label: "Rushing", keys: ["rush_yds", "rush_att", "rush_long"] },
    { label: "Combos", keys: ["rush_rec_yds", "pass_rush_yds"] },
    { label: "Touchdowns", keys: ["anytime_td", "first_td", "two_td"] },
    { label: "Kicking", keys: ["kick_pts", "fgm"] },
  ],
  NBA: [
    { label: "Main", keys: ["pts", "reb", "ast", "fg3m"] },
    { label: "Combos", keys: ["pra", "pr", "pa", "ra"] },
    { label: "Defense", keys: ["stl", "blk", "sb", "tov"] },
    { label: "Specials", keys: ["dd", "td", "first_basket"] },
    { label: "1st Quarter", keys: ["q1pts", "q1reb", "q1ast"] },
  ],
};

/** Lowest line we keep per market; books' far-down rungs (e.g. passing yards 49.5) are dropped. */
export const MIN_LINE: Record<string, number> = { pass_yds: 99.5 };
export const belowMinLine = (market: string, line: number) => line < (MIN_LINE[market] ?? -Infinity);

const NBA_GROUPS: Record<string, "pts" | "reb" | "ast" | "threes" | "combos" | "defense"> = {
  pts: "pts", reb: "reb", ast: "ast", fg3m: "threes", pra: "combos", pr: "combos", pa: "combos", ra: "combos", stl: "defense", blk: "defense", sb: "defense", tov: "defense",
};

/**
 * Market groups for Plays (every sport) and the parlay builder (football). Football combos go with their first stat (Pass+Rush → Passing, Rush+Rec → Rushing);
 * First TD, 2+ TDs and kicking are "Other". NBA attempts, free throws and 1st quarter markets are "Other" too.
 */
export type PlayGroup = "all" | "pass" | "rush" | "rec" | "td" | "pts" | "reb" | "ast" | "threes" | "combos" | "defense" | "other";
export function groupOf(key: string): Exclude<PlayGroup, "all"> {
  if (NBA_GROUPS[key]) return NBA_GROUPS[key];
  if (key.startsWith("pass")) return "pass";
  if (key.startsWith("rush")) return "rush";
  if (key.startsWith("rec")) return "rec";
  if (key === "anytime_td") return "td";
  return "other";
}

/** Short market names, so the line and market always sit on one line on phones. Markets not listed use their own short name. */
export const PHONE_NAMES: Record<string, string> = {
  rush_yds: "Rush Yds", rec_yds: "Rec Yds", rec: "Recs", pass_yds: "Pass Yds", pass_cmp: "Pass Comp", rush_att: "Rush Att", pass_att: "Pass Att",
  pass_td: "Pass TDs", pass_int: "INTs", rush_rec_yds: "Rush+Rec Yds", pass_rush_yds: "Pass+Rush Yds", rec_long: "Long Rec", rush_long: "Long Rush",
  pass_long: "Long Comp", kick_pts: "Kick Pts",
};

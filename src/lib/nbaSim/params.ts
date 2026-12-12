/**
 * NBA simulator parameters, per position. Pure data, no imports beyond types.
 *
 * Model: each stat's marginal is a negative binomial with variance = disp x mean (that is how
 * Unabated's fair odds behave across players; fitted to their prices for single stats).
 * Stats are tied together in each simulated game by a Gaussian copula with the correlations
 * below (fitted so Pts+Reb, Pts+Ast, Reb+Ast and PRA match Unabated's combo prices).
 *
 * The copula stands in for the spec's shared minutes/usage "game factor": a multiplicative
 * factor makes variance grow with mean^2, which over-widens high-volume players relative to
 * Unabated, while the copula keeps each stat's calibrated spread exactly.
 */
export type NbaPosition = "G" | "GF" | "F" | "FC" | "C";
export type NbaStat = "pts" | "reb" | "ast" | "blk" | "stl" | "tov" | "fg3m";
export const NBA_STATS: NbaStat[] = ["pts", "reb", "ast", "blk", "stl", "tov", "fg3m"];
export const NBA_POSITIONS: NbaPosition[] = ["G", "GF", "F", "FC", "C"];

export type Pair = `${NbaStat}-${NbaStat}`;

export interface NbaPositionParams {
  /** variance = disp x mean; disp <= 1 means Poisson */
  disp: Record<NbaStat, number>;
  /** Gaussian-copula correlation between two stats in the same game (unlisted pairs use `base`) */
  corr: Partial<Record<Pair, number>>;
  /** shared minutes/usage correlation applied to every pair not listed in `corr` */
  base: number;
}

const DISP: Record<NbaStat, number> = { pts: 2.1, reb: 1.7, ast: 1.1, blk: 1.15, stl: 1.15, tov: 1.0, fg3m: 1.2 };
// fitted to Unabated combo prices (see tests/nbaSim.test.ts)
const CORE: Partial<Record<Pair, number>> = { "pts-reb": 0.42, "pts-ast": 0.3, "reb-ast": 0.22 };

export const NBA_PARAMS: Record<NbaPosition, NbaPositionParams> = {
  G: { disp: DISP, base: 0.12, corr: { ...CORE, "ast-tov": 0.3, "pts-fg3m": 0.5, "pts-tov": 0.2 } },
  GF: { disp: DISP, base: 0.12, corr: { ...CORE, "ast-tov": 0.25, "pts-fg3m": 0.45, "pts-tov": 0.2 } },
  F: { disp: DISP, base: 0.12, corr: { ...CORE, "pts-fg3m": 0.4, "ast-tov": 0.2 } },
  FC: { disp: DISP, base: 0.12, corr: { ...CORE, "reb-blk": 0.25, "pts-fg3m": 0.3, "ast-tov": 0.2 } },
  C: { disp: DISP, base: 0.12, corr: { ...CORE, "reb-blk": 0.3, "pts-fg3m": 0.2, "ast-tov": 0.2 } },
};

/** ESPN / roster positions -> simulator positions. */
export function nbaSimPosition(pos: string): NbaPosition {
  const p = pos.toUpperCase().replace(/\s/g, "");
  if (p === "C") return "C";
  if (p === "FC" || p === "F-C" || p === "C-F") return "FC";
  if (p === "GF" || p === "G-F" || p === "F-G") return "GF";
  if (p === "PG" || p === "SG" || p === "G") return "G";
  return "F";
}

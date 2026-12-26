/**
 * Same-game parlays: how legs move together.
 *
 * Each leg is "this stat goes over (or under) its line". Two legs in the same game share a
 * latent correlation from NFL_SGP_CORR (QB passing yards and his WR's receiving yards go up
 * together; the two lead backs' carries pull apart, and so on). The chance every leg hits is the
 * Gaussian-copula probability with each leg's own hit chance as its marginal.
 * Legs in different games, and stats with no entry, are treated as independent.
 */
import type { EvalProp } from "./evaluate";
import { normCdf, normInv } from "./dist";
import { pricingPos } from "./positions";
import { NFL_SGP_CORR } from "./sgpCorrData";

export interface CorrLeg { e: EvalProp; label: string; p: number }

const STAT: Record<string, string> = {
  pass_yds: "pass_yds", pass_att: "pass_att", pass_cmp: "pass_cmp", pass_td: "pass_td",
  rush_yds: "rush_yds", rush_att: "rush_att", rec: "rec", rec_yds: "rec_yds",
  rush_rec_yds: "rush_rec_yds", pass_rush_yds: "pass_rush_yds", anytime_td: "atd",
};
const POS: Record<string, string> = { QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE" };

/** +1 for an over / Yes leg, -1 for an under / No leg. */
export const legSign = (l: { label: string }) => (/^u\d/.test(l.label) || / No$/.test(l.label) ? -1 : 1);

function slot(l: CorrLeg): string | null {
  const stat = STAT[l.e.market.key], pos = POS[pricingPos(l.e.player.sport, l.e.player.pos)];
  return stat && pos ? `${pos}:${stat}` : null;
}

/** Correlation between two legs hitting (sign-adjusted for under / No). */
export function legCorr(a: CorrLeg, b: CorrLeg): number {
  if (a.e.game.id !== b.e.game.id || a.e.player.id === b.e.player.id) return 0;
  const sa = slot(a), sb = slot(b);
  if (!sa || !sb) return 0;
  const rel = a.e.team.id === b.e.team.id ? "same" : "opp";
  const r = NFL_SGP_CORR[sa <= sb ? `${sa}|${sb}|${rel}` : `${sb}|${sa}|${rel}`] ?? 0;
  return r * legSign(a) * legSign(b);
}

// 20-point Gauss–Legendre nodes and weights on [0, 1] (Newton on the Legendre polynomial)
const [GL_X, GL_W] = (() => {
  const n = 20, xs: number[] = [], ws: number[] = [];
  for (let i = 1; i <= n; i++) {
    let x = Math.cos((Math.PI * (i - 0.25)) / (n + 0.5)), dp = 0;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = x;
      for (let k = 2; k <= n; k++) { const p2 = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = (n * (x * p1 - p0)) / (x * x - 1);
      const dx = p1 / dp; x -= dx;
      if (Math.abs(dx) < 1e-15) break;
    }
    xs.push((x + 1) / 2); ws.push(1 / ((1 - x * x) * dp * dp));
  }
  return [xs, ws];
})();

/** P(X <= h, Y <= k) for standard normals with correlation r (Plackett's integral). */
export function bvn(h: number, k: number, r: number): number {
  let s = 0;
  for (let i = 0; i < 20; i++) {
    const t = r * GL_X[i], q = 1 - t * t;
    s += GL_W[i] * Math.exp(-(h * h - 2 * t * h * k + k * k) / (2 * q)) / Math.sqrt(q);
  }
  return normCdf(h) * normCdf(k) + (r * s) / (2 * Math.PI);
}

function cholesky(R: number[][]): number[][] | null {
  const n = R.length, L = R.map(() => new Array(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = R[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (s <= 1e-9) return null; L[i][i] = Math.sqrt(s); }
      else L[i][j] = s / L[j][j];
    }
  return L;
}

const LATTICE = 512;
const ROOTS = [Math.sqrt(2), Math.sqrt(3), Math.sqrt(5)];

/** P(Z_i <= b_i for all i), Z ~ N(0, R): Genz's method on a fixed lattice (deterministic). */
function mvn(b: number[], R: number[][]): number {
  let L = cholesky(R);
  for (let shrink = 0.9; !L && shrink > 0.1; shrink -= 0.1) L = cholesky(R.map((row, i) => row.map((v, j) => (i === j ? 1 : v * shrink))));
  if (!L) return b.reduce((a, x) => a * normCdf(x), 1);
  const n = b.length, e0 = normCdf(b[0] / L[0][0]);
  const y = new Array(n).fill(0);
  let total = 0;
  for (let k = 0; k < LATTICE; k++) {
    let e = e0, f = e0;
    for (let i = 1; i < n; i++) {
      const w = ((k + 0.5) * ROOTS[i - 1]) % 1;
      y[i - 1] = normInv(Math.min(Math.max(w * e, 1e-12), 1 - 1e-12));
      let s = b[i];
      for (let j = 0; j < i; j++) s -= L[i][j] * y[j];
      e = normCdf(s / L[i][i]);
      f *= e;
    }
    total += f;
  }
  return total / LATTICE;
}

/** Chance every leg hits, allowing for same-game legs that move together. */
export function parlayProb(legs: CorrLeg[]): number {
  const n = legs.length;
  const ind = legs.reduce((a, l) => a * l.p, 1);
  if (n < 2) return ind;
  const R = legs.map((a, i) => legs.map((b, j) => (i === j ? 1 : legCorr(a, b))));
  if (R.every((row, i) => row.every((v, j) => i === j || v === 0))) return ind;
  const b = legs.map((l) => normInv(Math.min(Math.max(l.p, 1e-6), 1 - 1e-6)));
  const p = n === 2 ? bvn(b[0], b[1], R[0][1]) : mvn(b, R);
  return Math.min(Math.max(p, 0), Math.min(...legs.map((l) => l.p)));
}

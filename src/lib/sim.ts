import { calibrateDoubleDouble } from "./ddCalibration";
import { makeDist, makeHurdleGamma, makeShiftedGamma, rng, hashStr, normInv, type Dist, type DistKind } from "./dist";

/** Receiving-yards spread when a receptions projection is present (fitted to Unabated, Dec 2026). */
// receiving yards shape, fitted to Unabated's fair odds (Dec 12-13 screenshots)
export const REC_HURDLE = {
  sdK: 2.8, sdPow: 0.6, // WR (college with custom shapes in Settings only; NFL WR and TE use REC_COMPOUND, college uses CFB_YARDS)
  te: { sdK: 2.05, sdPow: 0.675, nbR: 10 },
  rb: { sdK: 2.0, sdPow: 0.7, nbR: 4 }, // more no-catch games
}; // refit to Unabated, Dec 13-17 (73 lines)

/** Rushing yards: gamma on carries > 0, sd = sdK x mean^sdPow (fitted to Unabated, Dec 12-17 screenshots). */
export const RUSH_HURDLE = { sdK: 3.06, sdPow: 0.55 };

import { COMBOS, STATS, type DispSlope, type MarketDef, type SkewShape, type StatDef } from "./markets";
import type { Sport } from "./types";
import { PASS_YDS_PRICING, yardsCdf } from "./nflSim/engine";

/** disp (variance ÷ mean), when set, sizes the spread instead of cv/minSd — e.g. NBA points ≈ 2.1. */
export interface StatSetting { dist: DistKind; cv: number; minSd: number; disp?: number; dispByPos?: { G: number; F: number; C: number; centerHybrids?: boolean }; dispSlope?: DispSlope; skew?: SkewShape; shift?: number; sdK?: number; sdPow?: number }
export interface SimSettings {
  stats: Record<string, StatSetting>; // keyed `${sport}:${stat}`
  correlation: number; // between combo components
  mcRuns: number;
  /** true once the user edits the shapes in Settings; otherwise the Unabated-matched defaults are always used */
  custom?: boolean;
}

/** College completions spread (variance / mean), fitted to Unabated's college prices on Dec 31, 2026 (16 lines, 10 QBs). NFL uses 1.45. */
export const CFB_CMP_DISP = 1.85;

export function defaultStatSettings(): Record<string, StatSetting> {
  const out: Record<string, StatSetting> = {};
  for (const sport of ["NBA", "NFL", "CFB"] as Sport[]) {
    for (const st of STATS[sport]) out[`${sport}:${st.key}`] = { dist: st.dist, cv: st.cv, minSd: st.minSd, ...(st.disp != null ? { disp: st.disp } : {}), ...(st.dispByPos ? { dispByPos: st.dispByPos } : {}), ...(st.dispSlope ? { dispSlope: st.dispSlope } : {}), ...(st.shift ? { shift: st.shift } : {}), ...(st.skew ? { skew: st.skew } : {}), ...(st.sdK != null ? { sdK: st.sdK, sdPow: st.sdPow ?? 0.5 } : {}) };
    for (const c of COMBOS[sport]) out[`${sport}:${c.key}`] = { dist: "negbin", cv: 0, minSd: 0, disp: c.disp, ...(c.shift ? { shift: c.shift } : {}), ...(c.dispByPos ? { dispByPos: c.dispByPos } : {}), ...(c.skew ? { skew: c.skew } : {}) };
  }
  out["CFB:pass_cmp"].disp = CFB_CMP_DISP;
  return out;
}

export const DEFAULT_SIM_SETTINGS: SimSettings = { stats: defaultStatSettings(), correlation: 0.25, mcRuns: 10000 };

export interface LineProbs { over: number; under: number; push: number }

export interface PropModel {
  mean: number;
  /** probabilities at a posted line (push only possible on whole-number lines) */
  at(line: number): LineProbs;
  /** distribution for charts: integer outcome -> probability */
  hist(): { x: number; p: number }[];
}

/** Passing yards from completions x yards per completion (the simulator method), when completions are projected. */
function passYdsDist(mean: number, completions: number): Dist {
  const y = yardsCdf("QB", "Passing", completions, mean, PASS_YDS_PRICING);
  const inv = (u: number) => {
    let lo = -50, hi = Math.max(100, mean * 4);
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (y.cdf(mid) < u) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  return { kind: "gamma", mean: y.mean, sd: y.sd, discrete: false, cdf: y.cdf, inv };
}

/**
 * NFL receiving yards, WR and TE: catches (Poisson for WR, slightly wider for TE) x lognormal yards per catch whose
 * spread is a fixed number of YARDS, not a % of yards per catch. Fitted to Unabated Dec 12-26 (103 lines).
 */
export const REC_COMPOUND = {
  WR: { sdPerCatch: 8.98, countDispersion: 1 },
  TE: { sdPerCatch: 6.48, countDispersion: 1.25 },
};
/**
 * Unabated prices very low receiving lines above the chance of a catch: over 0.5 yards is 58% on 0.7 projected catches, where Poisson gives 50%.
 * This share of no-catch games, fading by e^(-line / yards), counts as over the line. Fitted to Dec 26, 2026 (WAS @ MIN) and checked on all
 * 129 saved WR/TE lines. It copies Unabated on purpose: real games say about 45%, so edges on 0.5 lines are likely too high.
 */
export const REC_LOW_LINE = { share: 0.19, yards: 2 };
function recYdsDist(mean: number, receptions: number, c: { sdPerCatch: number; countDispersion: number }): Dist {
  const y = yardsCdf("WR", "Receiving", receptions, mean, {
    count: c.countDispersion > 1 ? "negbin" : "poisson", countDispersion: c.countDispersion, ypeCV: c.sdPerCatch / (mean / receptions),
  });
  const none = y.cdf(0);
  const cdf = (x: number) => (x < 0 ? 0 : y.cdf(x) - none * REC_LOW_LINE.share * Math.exp(-x / REC_LOW_LINE.yards));
  const inv = (u: number) => {
    if (u <= cdf(0)) return 0;
    let lo = 0, hi = Math.max(100, mean * 6);
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (cdf(mid) < u) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  // analyticModel adds +0.5 to continuous dists, so P(X <= 9) is read at 9.5, i.e. at the posted half-point line
  return { kind: "gamma", mean: y.mean, sd: y.sd, discrete: false, cdf, inv };
}

/** Straight-line lookup between [x, y] knots, flat outside them. */
function knots(x: number, k: [number, number][]): number {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (x <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (x - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
  return k[k.length - 1][1];
}
/** Extra touchdown spread as 1/r (0 = plain Poisson) by projected TDs. Fitted to Unabated Dec 13-26. */
export const TD_INV_R: Record<"RB" | "WR" | "TE", [number, number][]> = {
  RB: [[0.34, 0.5], [0.58, 0.59], [0.7, 0.58], [0.81, 0.43], [1.05, 0.25], [1.15, 0.05]],
  WR: [[0.25, 0.143], [0.37, 0.156], [0.49, 0.227], [0.72, 0]], // 0.49-0.72 is interpolated: no Unabated prices there yet
  TE: [[0.22, 0.085], [0.31, 0]],
};

/**
 * College yards, fitted to Unabated's college prices on Dec 31, 2026 (351 lines, 11 games). They run wider than NFL ones.
 * Passing and rushing use the yards projection alone: a random (Poisson) number of gains, each lognormal.
 * Receiving is catches x yards per catch, where the spread per catch is k x sqrt(yards per catch).
 */
export const CFB_YARDS = {
  pass: { perGain: 17.63, sd: 12.97 },
  rush: { perGain: 5.25, sd: 7.66 },
  rec: { countDispersion: 1.2, k: { WR: 3.1, TE: 2.51, RB: 3.0 } },
};
function cfbYardsDist(mean: number, count: number, sdPerGain: number, countDispersion = 1): Dist {
  const y = yardsCdf("WR", "Receiving", count, mean, { count: countDispersion > 1 ? "negbin" : "poisson", countDispersion, ypeCV: sdPerGain / (mean / count) });
  const inv = (u: number) => {
    if (u <= y.cdf(0)) return 0;
    let lo = 0, hi = Math.max(100, mean * 6);
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (y.cdf(mid) < u) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  return { kind: "gamma", mean: y.mean, sd: y.sd, discrete: false, cdf: y.cdf, inv };
}

function statDist(sport: Sport, stat: string, mean: number, sd: number | undefined, settings: SimSettings, receptions?: number, completions?: number, pos = "", rushAtt?: number): Dist {
  // QB rushing keeps the older curve: Unabated showed no college prices to check it against
  if (sport === "CFB" && sd == null && mean > 0 && !settings.custom) {
    if (stat === "pass_yds") return cfbYardsDist(mean, mean / CFB_YARDS.pass.perGain, CFB_YARDS.pass.sd);
    if (stat === "rush_yds" && !/^QB/i.test(pos)) return cfbYardsDist(mean, mean / CFB_YARDS.rush.perGain, CFB_YARDS.rush.sd);
    if (stat === "rec_yds" && receptions != null && receptions > 0) {
      const k = CFB_YARDS.rec.k[/^TE/i.test(pos) ? "TE" : /^(RB|FB)/i.test(pos) ? "RB" : "WR"];
      return cfbYardsDist(mean, receptions, k * Math.sqrt(mean / receptions), CFB_YARDS.rec.countDispersion);
    }
  }
  if (stat === "pass_yds" && sport !== "NBA" && sd == null && completions != null && completions > 0 && mean > 0) return passYdsDist(mean, completions);
  const st: StatSetting = settings.stats[`${sport}:${stat}`] ?? { dist: "normal", cv: 0.3, minSd: 1 };
  // receiving yards: no-catch chance from the receptions projection (matches Unabated)
  if (stat === "rec_yds" && sport !== "NBA" && sd == null && st.dist === "gamma" && receptions != null && receptions > 0 && mean > 0)
    {
    const g = /^TE/i.test(pos) ? "TE" : /^(RB|FB)/i.test(pos) ? null : "WR";
    if (g && sport === "NFL") return recYdsDist(mean, receptions, REC_COMPOUND[g]);
    const h: { sdK: number; sdPow: number; nbR?: number } = /^(RB|FB)/i.test(pos) ? REC_HURDLE.rb : /^TE/i.test(pos) ? REC_HURDLE.te
      : { sdK: REC_HURDLE.sdK, sdPow: REC_HURDLE.sdPow };
    return makeHurdleGamma(mean, receptions, h.sdK, h.sdPow, h.nbR);
  }
  // rushing yards: zero-carry chance from the rush attempts projection (fitted to Unabated, Dec 17: fixes low-volume backs)
  if (stat === "rush_yds" && sport !== "NBA" && sd == null && st.dist === "gamma" && st.sdK != null && rushAtt != null && rushAtt > 0 && mean > 0)
    return makeHurdleGamma(mean, rushAtt, RUSH_HURDLE.sdK, RUSH_HURDLE.sdPow);
  if (sd == null && st.shift) mean += st.shift;
  let kind = st.dist;
  const byPos = st.dispByPos ? posDisp(st.dispByPos, pos) : undefined;
  const slope = byPos != null && st.dispSlope ? posDisp(st.dispSlope, pos)! * Math.min(mean, st.dispSlope.cap) : 0;
  const disp = byPos != null ? Math.max(1, byPos + slope) : st.disp;
  const sdUse =
    sd ??
    (disp != null
      ? Math.sqrt(disp * mean)
      : st.sdK != null
        ? st.sdK * Math.pow(Math.max(mean, 0.01), st.sdPow ?? 0.5)
        : Math.max(st.minSd, st.cv * mean));
  // Poisson with a supplied sd larger than sqrt(mean) -> negative binomial
  if (kind === "poisson" && sd != null && sd * sd > mean * 1.05) kind = "negbin";
  if (kind === "negbin" && sdUse * sdUse <= mean) kind = "poisson";
  return makeDist(kind, mean, kind === "poisson" ? undefined : sdUse);
}

/** Spread for a position; hybrids (G-F, F-G, C-F) take the average of both positions (fitted to Unabated, Dec 17). */
export function posDisp(by: { G: number; F: number; C: number; centerHybrids?: boolean }, pos: string): number | undefined {
  const gs = pos.split(/[-/ ]/).map(posGroup).filter((g): g is "G" | "F" | "C" => g != null);
  if (by.centerHybrids && gs.includes("C")) return by.C; // steals: any center listing prices like a center (Unabated, Dec 16-17)
  return gs.length ? gs.reduce((a, g) => a + by[g], 0) / gs.length : undefined;
}

/** The less lopsided curve for NBA points and points combos (see SkewShape). Players without a position price as a forward. */
function skewDist(mean: number, shape: SkewShape, pos: string): Dist {
  const disp = posDisp(shape.disp, pos) ?? shape.disp.F, k = posDisp(shape.k, pos) ?? shape.k.F;
  return makeShiftedGamma(mean, Math.sqrt(disp * mean), k * Math.sqrt(disp / mean));
}

/** NBA position group: PG/SG/G -> G, SF/PF/F -> F, C -> C; hybrids use the first listed */
export function posGroup(pos: string): "G" | "F" | "C" | null {
  const p = pos.toUpperCase().split(/[-/ ]/)[0];
  if (p === "C") return "C";
  if (p.endsWith("G")) return "G";
  if (p.endsWith("F")) return "F";
  return null;
}

function isWhole(x: number) {
  return Math.abs(x - Math.round(x)) < 1e-9;
}

function analyticModel(d: Dist): PropModel {
  // Outcomes are integers. Continuous dists are treated with a continuity correction.
  const F = (x: number) => (d.discrete ? d.cdf(Math.floor(x + 1e-9)) : d.cdf(x + 0.5));
  // F(k) = P(X <= k) for integer k
  return {
    mean: d.mean,
    at(line) {
      if (isWhole(line)) {
        const below = F(line - 1);
        const atOrBelow = F(line);
        return { under: below, push: atOrBelow - below, over: 1 - atOrBelow };
      }
      const fl = Math.floor(line);
      const under = F(fl);
      return { under, over: 1 - under, push: 0 };
    },
    hist() {
      const hi = Math.ceil(d.mean + 4.5 * d.sd + 2);
      const out: { x: number; p: number }[] = [];
      let prev = 0;
      for (let k = 0; k <= hi; k++) {
        const c = F(k);
        out.push({ x: k, p: c - prev });
        prev = c;
      }
      return out;
    },
  };
}

/** Model from integer samples, via a counting histogram (O(n), no sort). */
function sampleModel(samples: Int32Array): PropModel {
  const n = samples.length;
  let max = 0, total = 0;
  for (let i = 0; i < n; i++) { if (samples[i] > max) max = samples[i]; total += samples[i]; }
  const counts = new Float64Array(max + 1);
  for (let i = 0; i < n; i++) counts[samples[i]]++;
  const cum = new Float64Array(max + 1); // cum[k] = #samples <= k
  let c = 0;
  for (let k = 0; k <= max; k++) { c += counts[k]; cum[k] = c; }
  const le = (x: number) => (x < 0 ? 0 : x >= max ? n : cum[Math.floor(x)]);
  return {
    mean: total / n,
    at(line) {
      if (isWhole(line)) {
        const a = le(line), b = le(line - 1);
        return { under: b / n, push: (a - b) / n, over: (n - a) / n };
      }
      const a = le(Math.floor(line));
      return { under: a / n, over: (n - a) / n, push: 0 };
    },
    hist() {
      return Array.from(counts, (v, k) => ({ x: k, p: v / n }));
    },
  };
}

/**
 * Shared correlated standard-normal draws (equicorrelated Gaussian copula), cached per
 * (components, rho, runs). Reusing the same draws across players (common random numbers)
 * keeps results stable and makes each model a cheap transform.
 */
const drawCache = new Map<string, { z: Float64Array[]; u: Float64Array[] }>();
function sharedDraws(nComp: number, rho: number, runs: number) {
  const r = Math.min(Math.max(rho, 0), 0.95);
  const key = `${nComp}|${r}|${runs}`;
  const hit = drawCache.get(key);
  if (hit) return hit;
  const rand = rng(hashStr(key));
  const gauss = () => {
    const u = Math.max(rand(), 1e-12), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const a = Math.sqrt(r), b = Math.sqrt(1 - r);
  const z = Array.from({ length: nComp }, () => new Float64Array(runs));
  const u = Array.from({ length: nComp }, () => new Float64Array(runs));
  for (let i = 0; i < runs; i++) {
    const common = gauss();
    for (let j = 0; j < nComp; j++) {
      const zz = a * common + b * gauss();
      z[j][i] = zz;
      u[j][i] = 0.5 * (1 + erfApprox(zz / Math.SQRT2));
    }
  }
  const out = { z, u };
  drawCache.set(key, out);
  return out;
}

function correlatedSamples(dists: Dist[], rho: number, runs: number): Int32Array[] {
  const { z, u } = sharedDraws(dists.length, rho, runs);
  return dists.map((d, j) => {
    const out = new Int32Array(runs);
    const zj = z[j], uj = u[j];
    if (d.discrete) {
      const table: number[] = [];
      const cap = Math.max(40, Math.ceil(d.mean + 12 * d.sd));
      let k = 0;
      do { table.push(d.cdf(k)); k++; } while (k <= cap && table[table.length - 1] < 1 - 1e-9);
      const last = table.length - 1;
      for (let i = 0; i < runs; i++) {
        const x = uj[i];
        let lo = 0, hi = last;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (table[mid] < x) lo = mid + 1; else hi = mid; }
        out[i] = lo;
      }
    } else if (d.kind === "gamma") {
      const kk = (d.mean / d.sd) ** 2, theta = (d.sd * d.sd) / d.mean;
      const c1 = 1 - 1 / (9 * kk), c2 = Math.sqrt(1 / (9 * kk));
      for (let i = 0; i < runs; i++) {
        const w = c1 + zj[i] * c2;
        const x = w > 0 ? kk * theta * w * w * w : 0;
        out[i] = Math.round(x);
      }
    } else {
      for (let i = 0; i < runs; i++) {
        const x = d.mean + d.sd * zj[i];
        out[i] = x > 0 ? Math.round(x) : 0;
      }
    }
    return out;
  });
}

function erfApprox(x: number): number {
  const s = Math.sign(x), a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
}

const cache = new Map<string, PropModel>();

/**
 * Build a model for a market given projected means (and optional sds) for each component stat.
 * Returns null if the market has no model or a required projection is missing.
 */
export function buildModel(
  sport: Sport,
  market: MarketDef,
  means: Record<string, number | undefined>,
  sds: Record<string, number | undefined>,
  settings: SimSettings,
  seedKey = "",
  pos = "",
): PropModel | null {
  const m = market.model;
  if (m.type === "none") return null;
  const stats = m.type === "single" ? [m.stat] : m.stats;
  if (m.type === "atLeast") {
    const lambdas = stats.map((k) => means[k]);
    if (lambdas.every((x) => x == null)) return null;
  } else if (stats.some((k) => means[k] == null)) return null;

  const skew = m.type === "single" || m.type === "sum" ? settings.stats[`${sport}:${m.type === "single" ? m.stat : market.key}`]?.skew : undefined;
  const key = JSON.stringify([sport, sport === "CFB" && !!settings.custom, market.key, stats.map((k) => [means[k], sds[k]]), m.type === "single" || m.type === "atLeast" ? 0 : [settings.correlation, settings.mcRuns], stats.map((k) => settings.stats[`${sport}:${k}`]), m.type === "sum" ? settings.stats[`${sport}:${market.key}`] : 0, seedKey, m.type === "atLeast" || stats.includes("rec_yds") || (sport === "CFB" && stats.includes("rush_yds")) || skew || (stats.some((k) => settings.stats[`${sport}:${k}`]?.dispByPos) || settings.stats[`${sport}:${market.key}`]?.dispByPos) ? pos : "", stats.includes("rec_yds") ? means.rec : null, stats.includes("pass_yds") ? means.pass_cmp : null, stats.includes("rush_yds") ? means.rush_att : null]);
  const hit = cache.get(key);
  if (hit) return hit;

  let model: PropModel;
  const comboSetting = m.type === "sum" ? settings.stats[`${sport}:${market.key}`] : undefined;
  const total = stats.reduce((a, k) => a + (means[k] ?? 0), 0);
  if (skew && total > 0 && stats.every((k) => sds[k] == null)) model = analyticModel(skewDist(total, skew, pos));
  else if (m.type === "single") {
    model = analyticModel(statDist(sport, m.stat, means[m.stat]!, sds[m.stat], settings, means.rec, means.pass_cmp, pos, means.rush_att));
    if (settings.stats[`${sport}:${m.stat}`]?.shift && sds[m.stat] == null) model = { ...model, mean: means[m.stat]! }; // show the projection, not the shifted mean
  } else if (comboSetting?.disp != null && stats.every((k) => sds[k] == null)) {
    // combo as one stat on the summed projection (matches Unabated)
    const proj = stats.reduce((a, k) => a + (means[k] ?? 0), 0);
    const mean = proj + (comboSetting.shift ?? 0);
    const disp = comboSetting.dispByPos ? posDisp(comboSetting.dispByPos, pos) ?? comboSetting.disp : comboSetting.disp;
    const kind = disp <= 1 ? "poisson" : "negbin";
    model = { ...analyticModel(makeDist(kind, mean, kind === "poisson" ? undefined : Math.sqrt(disp * mean))), mean: proj };
  } else if (m.type === "atLeast") {
    const lambda = stats.reduce((a, k) => a + (means[k] ?? 0), 0);
    // RB, WR and TE touchdowns get extra spread (negative binomial: var = λ + λ²/r) from TD_INV_R; QBs are plain Poisson.
    // College uses the same numbers: Unabated prices college touchdowns like NFL ones (211 lines, Dec 31, 2026).
    const P = sport !== "NBA" ? pos.toUpperCase() : "";
    const g = P.startsWith("RB") ? "RB" : P.startsWith("WR") ? "WR" : P.startsWith("TE") ? "TE" : null;
    const invR = g ? knots(lambda, TD_INV_R[g]) : 0;
    const r = invR > 1e-6 ? 1 / invR : 0;
    const d = r && lambda > 0 ? makeDist("negbin", lambda, Math.sqrt(lambda + (lambda * lambda) / r)) : makeDist("poisson", lambda);
    const k = m.k;
    model = {
      mean: lambda,
      at: () => { const pYes = 1 - d.cdf(k - 1); return { over: pYes, under: 1 - pYes, push: 0 }; },
      hist: () => analyticModel(d).hist(),
    };
  } else {
    const dists = stats.map((k) => statDist(sport, k, means[k]!, sds[k], settings, means.rec, means.pass_cmp, pos, means.rush_att));
    const samples = correlatedSamples(dists, settings.correlation, settings.mcRuns);
    if (m.type === "sum") {
      const tot = new Int32Array(settings.mcRuns);
      for (const arr of samples) for (let i = 0; i < tot.length; i++) tot[i] += arr[i];
      model = sampleModel(tot);
    } else {
      const need = m.need;
      let yes = 0;
      for (let i = 0; i < settings.mcRuns; i++) {
        let c = 0;
        for (const arr of samples) if (arr[i] >= 10) c++;
        if (c >= need) yes++;
      }
      const raw = yes / settings.mcRuns;
      const p = need === 2 && sport === "NBA" ? calibrateDoubleDouble(raw) : raw;
      model = {
        mean: p,
        at: () => ({ over: p, under: 1 - p, push: 0 }),
        hist: () => [{ x: 0, p: 1 - p }, { x: 1, p }],
      };
    }
  }
  if (cache.size > 20000) cache.clear();
  cache.set(key, model);
  return model;
}

/** P(over) and P(under) excluding pushes (what fair odds are built from). */
export function noPushProbs(p: LineProbs): { over: number; under: number } {
  const t = p.over + p.under;
  if (t <= 0) return { over: 0.5, under: 0.5 };
  return { over: p.over / t, under: p.under / t };
}

export function statLabel(sport: Sport, key: string): string {
  return STATS[sport].find((s: StatDef) => s.key === key)?.label ?? key;
}

export { normInv };

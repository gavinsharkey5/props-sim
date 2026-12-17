/**
 * NFL props simulator: 10,000 games from a count projection (completions / receptions / rushes)
 * and a yards projection. Each game draws the count, then that many per-play yardage values.
 * Pure TypeScript (no React) so the props pages can call it directly.
 */

export type NflPosition = "QB" | "WR" | "TE" | "RB";
export type NflStat = "Passing" | "Receiving" | "Rushing";

export interface NflStatConfig {
  count: "poisson" | "negbin";
  /** variance / mean of the count: < 1 tighter than Poisson, > 1 wider */
  countDispersion: number;
  ype: "lognormal" | "shiftedLognormal";
  /** coefficient of variation of the per-play yards (of the shifted draw for rushing) */
  ypeCV: number;
  shift: number;
  bucket: number;
  milestone: number;
  /** last range bucket is a catch-all ("200+") */
  rangeCap: number;
  countLabel: string;
  yardsLabel: string;
}

export const SIM_CONFIG: { iterations: number } & Record<NflStat, NflStatConfig> = {
  iterations: 10_000,
  Passing: { count: "negbin", countDispersion: 0.2, ype: "lognormal", ypeCV: 0.8, shift: 0, bucket: 20, milestone: 300, rangeCap: 500, countLabel: "Completions", yardsLabel: "Passing Yards" },
  Receiving: { count: "poisson", countDispersion: 1, ype: "lognormal", ypeCV: 0.9, shift: 0, bucket: 10, milestone: 100, rangeCap: 200, countLabel: "Receptions", yardsLabel: "Receiving Yards" },
  Rushing: { count: "negbin", countDispersion: 1.3, ype: "shiftedLognormal", ypeCV: 0.8, shift: -3, bucket: 10, milestone: 100, rangeCap: 200, countLabel: "Rushes", yardsLabel: "Rushing Yards" },
};

export const NFL_POSITIONS: NflPosition[] = ["QB", "WR", "TE", "RB"];
export const NFL_POSITION_STATS: Record<NflPosition, NflStat[]> = { QB: ["Passing"], WR: ["Receiving"], TE: ["Receiving"], RB: ["Rushing", "Receiving"] };

/** per-position overrides (fitted to Unabated runs) */
const POS_TWEAKS: Partial<Record<`${NflPosition}:${NflStat}`, Partial<NflStatConfig>>> = {
  "TE:Receiving": { ypeCV: 0.8 },
  "RB:Receiving": { ypeCV: 1.0 },
};
export function statConfig(pos: NflPosition, stat: NflStat): NflStatConfig {
  return { ...SIM_CONFIG[stat], ...(POS_TWEAKS[`${pos}:${stat}`] ?? {}) };
}

// ---------- RNG ----------
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(r: () => number) {
  let u = 0;
  while (u === 0) u = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}
function gamma(r: () => number, k: number): number {
  if (k < 1) return gamma(r, k + 1) * Math.pow(r() || 1e-12, 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = normal(r); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = r();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
function poisson(r: () => number, lam: number): number {
  if (lam <= 0) return 0;
  if (lam < 30) {
    const L = Math.exp(-lam);
    let k = 0, p = 1;
    do { k++; p *= r(); } while (p > L);
    return k - 1;
  }
  return Math.max(0, Math.round(lam + Math.sqrt(lam) * normal(r)));
}

// ---------- exact count distribution ----------
interface CountDist { pmf: Float64Array; draw: (r: () => number) => number }
export function countDist(kind: NflStatConfig["count"], mean: number, disp: number): CountDist {
  const d = kind === "poisson" ? 1 : disp;
  const max = Math.max(20, Math.ceil(mean + 12 * Math.sqrt(Math.max(mean, 1) * Math.max(d, 1)) + 10));
  const pmf = new Float64Array(max + 1);
  if (d < 0.999) {
    // binomial with variance = d * mean
    const n = Math.max(Math.ceil(mean), Math.round(mean / (1 - d)));
    const p = Math.min(1, mean / n);
    let lp = n * Math.log(1 - p || 1e-300);
    for (let k = 0; k <= Math.min(n, max); k++) {
      if (k > 0) lp += Math.log((n - k + 1) / k) + Math.log(p / (1 - p || 1e-300));
      pmf[k] = Math.exp(lp);
    }
  } else if (d > 1.001) {
    // negative binomial with variance = d * mean
    const rr = mean / (d - 1), p = 1 / d;
    let lp = rr * Math.log(p);
    for (let k = 0; k <= max; k++) {
      if (k > 0) lp += Math.log((k - 1 + rr) / k) + Math.log(1 - p);
      pmf[k] = Math.exp(lp);
    }
  } else {
    let lp = -mean;
    for (let k = 0; k <= max; k++) {
      if (k > 0) lp += Math.log(mean / k);
      pmf[k] = Math.exp(lp);
    }
  }
  const cdf = new Float64Array(max + 1);
  let acc = 0;
  for (let k = 0; k <= max; k++) { acc += pmf[k]; cdf[k] = acc; }
  const draw = (r: () => number) => {
    const u = r() * acc;
    let lo = 0, hi = max;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < u) lo = m + 1; else hi = m; }
    return lo;
  };
  void poisson;
  return { pmf, draw };
}

// ---------- simulation ----------
export interface NflSimInput { position: NflPosition; stat: NflStat; projCount: number; projYards: number; iterations?: number; seed?: number; config?: Partial<NflStatConfig> }
export interface NflSimResult {
  counts: Int16Array;
  yards: Int16Array;
  countPmf: Float64Array;
  meta: { position: NflPosition; stat: NflStat; projCount: number; projYards: number; iterations: number; seed: number; config: NflStatConfig; ms: number };
}

export function simulate(input: NflSimInput): NflSimResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const cfg = { ...statConfig(input.position, input.stat), ...(input.config ?? {}) };
  const n = input.iterations ?? SIM_CONFIG.iterations;
  const seed = input.seed ?? Math.floor(Math.random() * 2 ** 31);
  const r = mulberry32(seed);
  const cd = countDist(cfg.count, input.projCount, cfg.countDispersion);
  const mu = input.projYards / input.projCount; // yards per play
  const shift = cfg.ype === "shiftedLognormal" ? cfg.shift : 0;
  const m = mu - shift; // mean of the lognormal draw
  const s2 = Math.log(1 + cfg.ypeCV * cfg.ypeCV);
  const lmu = Math.log(Math.max(m, 1e-6)) - s2 / 2, ls = Math.sqrt(s2);
  const counts = new Int16Array(n), yards = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const k = cd.draw(r);
    let y = 0;
    for (let j = 0; j < k; j++) y += Math.exp(lmu + ls * normal(r)) + shift;
    counts[i] = k;
    yards[i] = Math.round(y);
  }
  void gamma;
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return { counts, yards, countPmf: cd.pmf, meta: { position: input.position, stat: input.stat, projCount: input.projCount, projYards: input.projYards, iterations: n, seed, config: cfg, ms: t1 - t0 } };
}

// ---------- aggregation ----------
export interface LineRow { line: number; pOver: number; pUnder: number; pPush: number }

/** over/under at every line (0.5 steps). Whole lines report push-removed odds via pOver/pUnder normalised in `noPush`. */
export function yardLines(res: NflSimResult): LineRow[] {
  const ys = res.yards, n = ys.length;
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) { if (ys[i] < lo) lo = ys[i]; if (ys[i] > hi) hi = ys[i]; }
  const freq = new Int32Array(hi - lo + 1);
  for (let i = 0; i < n; i++) freq[ys[i] - lo]++;
  const rows: LineRow[] = [];
  let below = 0; // count of totals < v
  for (let v = Math.min(0, lo); v <= hi; v++) {
    const f = v >= lo ? freq[v - lo] : 0;
    rows.push({ line: v, pUnder: below / n, pPush: f / n, pOver: (n - below - f) / n });
    below += f;
    rows.push({ line: v + 0.5, pUnder: below / n, pPush: 0, pOver: (n - below) / n });
  }
  return rows;
}

/** exact over/under for the count stat from the count distribution */
export function countLines(res: NflSimResult): LineRow[] {
  const pmf = res.countPmf;
  const tot = pmf.reduce((a, b) => a + b, 0);
  const rows: LineRow[] = [];
  let below = 0;
  for (let k = 0; k < pmf.length; k++) {
    const f = pmf[k] / tot;
    rows.push({ line: k, pUnder: below, pPush: f, pOver: Math.max(0, 1 - below - f) });
    below += f;
    rows.push({ line: k + 0.5, pUnder: below, pPush: 0, pOver: Math.max(0, 1 - below) });
  }
  return rows;
}

export const noPush = (r: LineRow) => {
  const s = r.pOver + r.pUnder;
  return s > 0 ? { over: r.pOver / s, under: r.pUnder / s } : { over: 0, under: 0 };
};

export function rangeTable(res: NflSimResult): { label: string; low: number; p: number }[] {
  const { bucket, rangeCap, ype } = res.meta.config;
  const n = res.yards.length;
  const out = new Map<number, number>();
  let neg = 0, cap = 0, hi = 0;
  for (const y of res.yards) {
    if (y < 0) neg++;
    else if (y >= rangeCap) cap++;
    else { const b = Math.floor(y / bucket) * bucket; out.set(b, (out.get(b) ?? 0) + 1); if (b > hi) hi = b; }
  }
  const rows: { label: string; low: number; p: number }[] = [];
  if (ype === "shiftedLognormal" || neg > 0) rows.push({ label: "< 0", low: -1, p: neg / n });
  for (let b = 0; b <= hi; b += bucket) rows.push({ label: `${b} - ${b + bucket - 1}`, low: b, p: (out.get(b) ?? 0) / n });
  rows.push({ label: `${rangeCap}+`, low: rangeCap, p: cap / n });
  return rows;
}

export function summary(res: NflSimResult) {
  const ys = Array.from(res.yards).sort((a, b) => a - b);
  const n = ys.length;
  const mean = ys.reduce((a, b) => a + b, 0) / n;
  const median = ys[Math.floor(n / 2)];
  const sd = Math.sqrt(ys.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const ms = res.meta.config.milestone;
  const pMilestone = ys.filter((y) => y >= ms).length / n;
  return { mean, median, sd, milestone: ms, pMilestone };
}

export function histogram(res: NflSimResult): { total: number; games: number }[] {
  const m = new Map<number, number>();
  for (const y of res.yards) m.set(y, (m.get(y) ?? 0) + 1);
  const keys = [...m.keys()];
  const lo = Math.min(...keys), hi = Math.max(...keys);
  const out = [];
  for (let v = lo; v <= hi; v++) out.push({ total: v, games: m.get(v) ?? 0 });
  return out;
}

export function nflSeed(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------- exact-ish pricing (no sampling noise) for the props pages ----------
function normCdf(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-z * z / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}
/**
 * The simulator's yards distribution without sampling: P(total yards <= x) =
 * sum over counts k of P(count = k) * P(sum of k per-play draws <= x). The sum of k lognormal
 * draws is approximated by one lognormal with the same mean and variance (Fenton-Wilkinson).
 * Matches simulate() to within ~0.3 points on half-point lines.
 */
export function yardsCdf(pos: NflPosition, stat: NflStat, projCount: number, projYards: number, over?: Partial<NflStatConfig>): { cdf: (x: number) => number; mean: number; sd: number } {
  const cfg = { ...statConfig(pos, stat), ...(over ?? {}) };
  const cd = countDist(cfg.count, projCount, cfg.countDispersion);
  const shift = cfg.ype === "shiftedLognormal" ? cfg.shift : 0;
  const m = Math.max(projYards / projCount - shift, 1e-6);
  const v1 = (cfg.ypeCV * m) ** 2;
  const terms: { w: number; k: number; lmu: number; ls: number }[] = [];
  let mean = 0, ex2 = 0, tot = 0;
  for (let k = 0; k < cd.pmf.length; k++) {
    const w = cd.pmf[k];
    if (w < 1e-10) continue;
    tot += w;
    if (k === 0) { terms.push({ w, k, lmu: 0, ls: 0 }); continue; }
    const km = k * m, kv = k * v1;
    const s2 = Math.log(1 + kv / (km * km));
    terms.push({ w, k, lmu: Math.log(km) - s2 / 2, ls: Math.sqrt(s2) });
    const mk = km + k * shift;
    mean += w * mk; ex2 += w * (kv + mk * mk);
  }
  mean /= tot; ex2 /= tot;
  const cdf = (x: number) => {
    let acc = 0;
    for (const t of terms) {
      if (t.k === 0) { if (x >= 0) acc += t.w; continue; }
      const y = x - t.k * shift;
      if (y <= 0) continue;
      acc += t.w * normCdf((Math.log(y) - t.lmu) / t.ls);
    }
    return acc / tot;
  };
  return { cdf, mean, sd: Math.sqrt(Math.max(ex2 - mean * mean, 1e-9)) };
}

/** Passing yards as priced on the props pages: the simulator method with settings fitted to Unabated's grid prices. */
export const PASS_YDS_PRICING: Partial<NflStatConfig> = { countDispersion: 0, ypeCV: 0.85 }; // refit to Unabated, Dec 12-17 (22 lines)

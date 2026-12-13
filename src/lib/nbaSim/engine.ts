import { calibrateDoubleDouble } from "../ddCalibration";
/**
 * NBA player simulator: 10,000 correlated games from per-game projection means.
 * Pure TypeScript (no React / Next imports) so it runs in the browser, an API route or a cron.
 */
import { NBA_PARAMS, NBA_STATS, type NbaPosition, type NbaPositionParams, type NbaStat, type Pair } from "./params";

export type NbaMarket =
  | "Points" | "Rebounds" | "Assists"
  | "PointsRebounds" | "PointsAssists" | "ReboundsAssists" | "PointsReboundsAssists"
  | "Blocks" | "Steals" | "Turnovers" | "ThreePointersMade";

export const NBA_MARKETS: { key: NbaMarket; label: string; stats: NbaStat[]; site: string }[] = [
  { key: "Points", label: "Points", stats: ["pts"], site: "pts" },
  { key: "Rebounds", label: "Rebounds", stats: ["reb"], site: "reb" },
  { key: "Assists", label: "Assists", stats: ["ast"], site: "ast" },
  { key: "PointsRebounds", label: "Pts + Reb", stats: ["pts", "reb"], site: "pr" },
  { key: "PointsAssists", label: "Pts + Ast", stats: ["pts", "ast"], site: "pa" },
  { key: "ReboundsAssists", label: "Reb + Ast", stats: ["reb", "ast"], site: "ra" },
  { key: "PointsReboundsAssists", label: "Pts + Reb + Ast", stats: ["pts", "reb", "ast"], site: "pra" },
  { key: "Blocks", label: "Blocks", stats: ["blk"], site: "blk" },
  { key: "Steals", label: "Steals", stats: ["stl"], site: "stl" },
  { key: "Turnovers", label: "Turnovers", stats: ["tov"], site: "tov" },
  { key: "ThreePointersMade", label: "3-Pointers Made", stats: ["fg3m"], site: "fg3m" },
];
/** our market key (and the Odds API name) -> simulator market */
export const SITE_TO_SIM: Record<string, NbaMarket> = Object.fromEntries(NBA_MARKETS.map((m) => [m.site, m.key]));
export const ODDS_API_TO_SIM: Record<string, NbaMarket> = {
  player_points: "Points", player_rebounds: "Rebounds", player_assists: "Assists",
  player_points_rebounds: "PointsRebounds", player_points_assists: "PointsAssists", player_rebounds_assists: "ReboundsAssists",
  player_points_rebounds_assists: "PointsReboundsAssists", player_blocks: "Blocks", player_steals: "Steals",
  player_turnovers: "Turnovers", player_threes: "ThreePointersMade",
};

export interface NbaSimInput {
  position: NbaPosition;
  means: Partial<Record<NbaStat, number>>;
  nSims?: number; // default 10,000
  seed?: number; // reproducible results
  /** override parameters (e.g. dispersions from Settings) */
  params?: Partial<NbaPositionParams>;
}

export interface LineRow { line: number; pOver: number; pUnder: number; pPush: number }

export interface MarketResult {
  market: NbaMarket;
  mean: number;
  median: number;
  sd: number;
  histogram: { total: number; games: number }[];
  ladder: LineRow[];
}

export interface NbaSimResult {
  markets: Record<NbaMarket, MarketResult>;
  doubleDouble: number;
  tripleDouble: number;
  nSims: number;
  ms: number;
}

// ---------- maths ----------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** standard normal CDF (Abramowitz–Stegun 7.1.26 on erf, |err| < 1.5e-7) */
function phi(x: number) {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** cumulative table for a negative binomial with variance = disp x mean (Poisson when disp <= 1) */
function cdfTable(mean: number, disp: number): Float64Array {
  if (mean <= 0) return new Float64Array([1]);
  const out: number[] = [];
  let pmf: number, step: (k: number) => number;
  if (disp <= 1.0001) {
    pmf = Math.exp(-mean);
    step = (k) => mean / (k + 1);
  } else {
    const r = mean / (disp - 1); // var = m + m^2/r = disp*m
    const p = r / (r + mean);
    pmf = Math.exp(r * Math.log(p));
    step = (k) => ((k + r) / (k + 1)) * (1 - p);
  }
  let c = 0;
  for (let k = 0; k < 2000; k++) {
    c += pmf;
    out.push(Math.min(1, c));
    if (c > 1 - 1e-9 && k > mean) break;
    pmf *= step(k);
  }
  out[out.length - 1] = 1;
  return Float64Array.from(out);
}

function invCdf(tab: Float64Array, u: number) {
  let lo = 0, hi = tab.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tab[mid] >= u) hi = mid; else lo = mid + 1;
  }
  return lo;
}

/** Cholesky of a correlation matrix; shrinks off-diagonals until positive definite. */
function cholesky(R: number[][]): number[][] {
  const n = R.length;
  for (let shrink = 1; shrink > 0.05; shrink *= 0.9) {
    const A = R.map((row, i) => row.map((v, j) => (i === j ? 1 : v * shrink)));
    const L = A.map(() => new Array(n).fill(0));
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      for (let j = 0; j <= i; j++) {
        let s = A[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) { if (s <= 1e-10) { ok = false; break; } L[i][i] = Math.sqrt(s); }
        else L[i][j] = s / L[j][j];
      }
    }
    if (ok) return L;
  }
  return R.map((_, i) => R.map((__, j) => (i === j ? 1 : 0)));
}

function corrMatrix(p: NbaPositionParams): number[][] {
  return NBA_STATS.map((a, i) => NBA_STATS.map((b, j) => {
    if (i === j) return 1;
    return p.corr[`${a}-${b}` as Pair] ?? p.corr[`${b}-${a}` as Pair] ?? p.base;
  }));
}

// ---------- engine ----------

export function simulateNbaPlayer(input: NbaSimInput): NbaSimResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const n = input.nSims ?? 10000;
  const params: NbaPositionParams = { ...NBA_PARAMS[input.position], ...input.params } as NbaPositionParams;
  const rand = mulberry32(input.seed ?? Math.floor(Math.random() * 2 ** 31));
  const S = NBA_STATS.length;
  const means = NBA_STATS.map((s) => Math.max(0, Math.min(80, input.means[s] ?? 0)));
  const tabs = NBA_STATS.map((s, i) => cdfTable(means[i], params.disp[s] ?? 1));
  const L = cholesky(corrMatrix(params));
  const draws = NBA_STATS.map(() => new Int16Array(n));
  const iPts = NBA_STATS.indexOf("pts"), i3 = NBA_STATS.indexOf("fg3m");

  const z = new Float64Array(S), e = new Float64Array(S);
  let spare: number | null = null;
  const gauss = () => {
    if (spare != null) { const v = spare; spare = null; return v; }
    let u = 0; while (u <= 1e-12) u = rand();
    const v = rand(), r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
  for (let g = 0; g < n; g++) {
    for (let i = 0; i < S; i++) e[i] = gauss();
    for (let i = 0; i < S; i++) { let s = 0; for (let k = 0; k <= i; k++) s += L[i][k] * e[k]; z[i] = s; }
    for (let i = 0; i < S; i++) draws[i][g] = means[i] > 0 ? invCdf(tabs[i], phi(z[i])) : 0;
    // a player can't score fewer points than his made threes are worth
    if (draws[iPts][g] < 3 * draws[i3][g]) draws[iPts][g] = 3 * draws[i3][g];
  }

  const col = (s: NbaStat) => draws[NBA_STATS.indexOf(s)];
  const markets = {} as Record<NbaMarket, MarketResult>;
  for (const m of NBA_MARKETS) {
    const cols = m.stats.map(col);
    const tot = new Int32Array(n);
    for (let g = 0; g < n; g++) { let s = 0; for (const c of cols) s += c[g]; tot[g] = s; }
    markets[m.key] = summarize(m.key, tot);
  }
  let dd = 0, td = 0;
  const P = col("pts"), R = col("reb"), A = col("ast");
  for (let g = 0; g < n; g++) {
    const k = (P[g] >= 10 ? 1 : 0) + (R[g] >= 10 ? 1 : 0) + (A[g] >= 10 ? 1 : 0);
    if (k >= 2) dd++;
    if (k === 3) td++;
  }
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return { markets, doubleDouble: calibrateDoubleDouble(dd / n), tripleDouble: td / n, nSims: n, ms: t1 - t0 };
}

function summarize(market: NbaMarket, tot: Int32Array): MarketResult {
  const n = tot.length;
  let max = 0, sum = 0, sq = 0;
  for (let g = 0; g < n; g++) { const v = tot[g]; if (v > max) max = v; sum += v; sq += v * v; }
  const counts = new Int32Array(max + 1);
  for (let g = 0; g < n; g++) counts[tot[g]]++;
  const mean = sum / n;
  let c = 0, median = 0;
  for (let v = 0; v <= max; v++) { c += counts[v]; if (c >= n / 2) { median = v; break; } }
  const histogram = Array.from(counts, (games, total) => ({ total, games }));
  // ladder 0, 0.5, 1, ... max with pushes removed on whole numbers
  const below = new Float64Array(max + 2); // below[v] = P(X < v)
  for (let v = 1; v <= max + 1; v++) below[v] = below[v - 1] + counts[v - 1] / n;
  const ladder: LineRow[] = [];
  for (let L2 = 0; L2 <= 2 * max; L2++) {
    const line = L2 / 2;
    if (L2 % 2 === 1) {
      const pu = below[Math.ceil(line)];
      ladder.push({ line, pOver: 1 - pu, pUnder: pu, pPush: 0 });
    } else {
      const v = L2 / 2, push = counts[v] / n, pu = below[v], po = 1 - pu - push;
      const k = 1 - push;
      ladder.push({ line, pOver: k > 0 ? po / k : 0, pUnder: k > 0 ? pu / k : 0, pPush: push });
    }
  }
  return { market, mean, median, sd: Math.sqrt(Math.max(0, sq / n - mean * mean)), histogram, ladder };
}

/** Fair over/under at any line from a result (lines beyond the ladder are certain). */
export function ladderAt(r: MarketResult, line: number): LineRow {
  const i = Math.round(line * 2);
  if (i < 0) return { line, pOver: 1, pUnder: 0, pPush: 0 };
  return r.ladder[i] ?? { line, pOver: 0, pUnder: 1, pPush: 0 };
}

/** Stable seed for a set of inputs, so the same projection always prices the same. */
export function simKey(position: NbaPosition, means: Partial<Record<NbaStat, number>>) {
  return `${position}|${NBA_STATS.map((s) => (means[s] ?? 0).toFixed(2)).join(",")}`;
}
export function seedFor(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Fair American odds for a probability; null when the outcome is certain either way (shown as "—"). */
export function fairAmerican(p: number): number | null {
  if (!(p > 0) || !(p < 1)) return null;
  return p >= 0.5 ? Math.round((-100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p);
}

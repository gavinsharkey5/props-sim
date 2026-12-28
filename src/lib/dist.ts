/** Probability distributions used by the simulator. */

export type DistKind = "normal" | "gamma" | "poisson" | "negbin";

// ---------- special functions ----------
function erf(x: number): number {
  // Abramowitz & Stegun 7.1.26 (max error ~1.5e-7)
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

export function normCdf(x: number, mu = 0, sd = 1): number {
  return 0.5 * (1 + erf((x - mu) / (sd * Math.SQRT2)));
}

/** Inverse standard normal CDF (Acklam). */
export function normInv(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  const q0 = Math.min(Math.max(p, 1e-12), 1 - 1e-12);
  if (q0 < pl) {
    const q = Math.sqrt(-2 * Math.log(q0));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (q0 > 1 - pl) {
    const q = Math.sqrt(-2 * Math.log(1 - q0));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = q0 - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function lgamma(x: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp0 = x + 5.5;
  const tmp = tmp0 - (x + 0.5) * Math.log(tmp0);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += g[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Regularized lower incomplete gamma P(a, x). */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let sum = 1 / a, del = sum, ap = a;
    for (let n = 0; n < 500; n++) {
      ap += 1; del *= x / ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  // continued fraction for Q
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

// ---------- distribution objects ----------
export interface Dist {
  kind: DistKind;
  mean: number;
  sd: number;
  /** P(X <= x). For discrete dists x is floored. */
  cdf(x: number): number;
  /** Inverse CDF (used for Monte Carlo via Gaussian copula). */
  inv(u: number): number;
  discrete: boolean;
}

export function makeDist(kind: DistKind, mean: number, sd?: number): Dist {
  const m = Math.max(mean, 1e-6);
  switch (kind) {
    case "poisson": {
      const cdf = memoCdf((x: number) => {
        const k = Math.floor(x);
        if (k < 0) return 0;
        let term = Math.exp(-m), sum = term;
        for (let i = 1; i <= k; i++) { term *= m / i; sum += term; }
        return Math.min(1, sum);
      });
      return { kind, mean: m, sd: Math.sqrt(m), cdf, inv: (u) => discreteInv(cdf, u, m), discrete: true };
    }
    case "negbin": {
      const v = Math.max((sd ?? Math.sqrt(m)) ** 2, m * 1.0001);
      // mean m, variance v: r = m^2/(v-m), p = m/v
      const r = (m * m) / (v - m);
      const p = m / v;
      const cdf = memoCdf((x: number) => {
        const k = Math.floor(x);
        if (k < 0) return 0;
        let pmf = Math.pow(p, r), sum = pmf;
        for (let i = 1; i <= k; i++) { pmf *= ((i - 1 + r) / i) * (1 - p); sum += pmf; }
        return Math.min(1, sum);
      });
      return { kind, mean: m, sd: Math.sqrt(v), cdf, inv: (u) => discreteInv(cdf, u, m), discrete: true };
    }
    case "gamma": {
      const s = Math.max(sd ?? m * 0.4, 1e-6);
      const k = (m / s) ** 2;
      const theta = (s * s) / m;
      const cdf = (x: number) => gammaP(k, Math.max(0, x) / theta);
      const inv = (u: number) => {
        // Wilson–Hilferty approximation
        const z = normInv(u);
        const w = 1 - 1 / (9 * k) + z * Math.sqrt(1 / (9 * k));
        return Math.max(0, k * theta * w * w * w);
      };
      return { kind, mean: m, sd: s, cdf, inv, discrete: false };
    }
    case "normal":
    default: {
      const s = Math.max(sd ?? m * 0.25, 1e-6);
      return {
        kind: "normal", mean: m, sd: s,
        cdf: (x) => normCdf(x, m, s),
        inv: (u) => Math.max(0, m + s * normInv(u)),
        discrete: false,
      };
    }
  }
}

/**
 * A gamma curve slid sideways, so its lopsidedness (`skew`) can be set apart from its mean and sd. Whole-number outcomes come from
 * rounding it, the way analyticModel treats every continuous curve.
 */
export function makeShiftedGamma(mean: number, sd: number, skew: number): Dist {
  const a = 4 / (skew * skew), b = (sd * skew) / 2, start = mean - a * b;
  const g = makeDist("gamma", a * b, sd);
  return { kind: "gamma", mean, sd, discrete: false, cdf: (x) => g.cdf(x - start), inv: (u) => Math.max(0, start + g.inv(u)) };
}

function discreteInv(cdf: (x: number) => number, u: number, m: number): number {
  let k = 0;
  const cap = Math.max(50, Math.ceil(m * 10));
  while (k < cap && cdf(k) < u) k++;
  return k;
}

/** Memoize a discrete CDF on integer k. */
function memoCdf(f: (k: number) => number): (x: number) => number {
  const tab: number[] = [];
  return (x: number) => {
    const k = Math.floor(x);
    if (k < 0) return 0;
    if (k > 5000) return f(k);
    let v = tab[k];
    if (v === undefined) { v = f(k); tab[k] = v; }
    return v;
  };
}

/** Seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Receiving yards with a chance of no catch: P(0) = e^-receptions, otherwise gamma yards with
 * mean = projection / (1 - P(0)) and sd = sdK x mean^sdPow. Fitted to Unabated's fair odds.
 */
/** nbR: chance of no catch from a negative binomial with this r (more zero-catch games than Poisson); omit for Poisson. */
export function makeHurdleGamma(mean: number, receptions: number, sdK: number, sdPow: number, nbR?: number): Dist {
  const rec = Math.max(receptions, 0.01);
  const p0 = Math.min(nbR ? Math.pow(1 + rec / nbR, -nbR) : Math.exp(-rec), 0.999);
  const mc = mean / (1 - p0);
  const g = makeDist("gamma", mc, sdK * Math.pow(mc, sdPow));
  const variance = (1 - p0) * (g.sd * g.sd + mc * mc) - mean * mean;
  return {
    kind: "gamma",
    mean,
    sd: Math.sqrt(Math.max(variance, 1e-9)),
    discrete: false,
    cdf: (x: number) => (x < 0 ? 0 : p0 + (1 - p0) * g.cdf(x)),
    inv: (u: number) => (u <= p0 ? 0 : g.inv((u - p0) / (1 - p0))),
  };
}

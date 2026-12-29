import { MARKET_BY_KEY } from "./markets";
import { americanToProb, probToAmerican } from "./odds";
import { buildModel, noPushProbs, type SimSettings } from "./sim";
import type { Sport } from "./types";

/** Columns the Chrome prompt writes (see auditPrompts.ts). */
export const AUDIT_HEADER = "sport,market,player,position,team,proj_1_label,proj_1,proj_2_label,proj_2,proj_3_label,proj_3,minutes,line,fair_over,fair_under,book,book_over,book_under,edge_over_pct,edge_under_pct";

export interface AuditLine {
  sport: Sport;
  market: string; // Unabated's market name
  marketKey: string; // ours
  player: string;
  pos: string;
  team: string;
  proj: string; // projection as shown, e.g. "Yds 64.9 · Rec 3.9"
  line: number;
  theirs: number; // Unabated fair over / yes, American
  ours: number | null; // ours, American
  diff: number | null; // our probability minus theirs, in percentage points
  sameWhole?: boolean; // yardage and completions: equal to Unabated once ours is rounded to a whole percent, as theirs are
  note?: string; // why we could not price it
}

export interface MarketSummary { market: string; n: number; avg: number; worst: number; skipped: number; same: number | null /* lines equal at a whole percent; null where Unabated does not round */ }

/** Unabated shows these markets' fair odds rounded to a whole percent, which alone can put us up to 0.5 points apart. */
const WHOLE_PCT = ["pass_yds", "rush_yds", "rec_yds", "pass_cmp"];

/** Green within 1 point, yellow 1-2, red over 2. */
export const band = (d: number | null) => (d == null ? "none" : Math.abs(d) <= 1 ? "ok" : Math.abs(d) <= 2 ? "warn" : "bad");

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const num = (s: string | undefined) => {
  if (s == null) return NaN;
  const t = s.trim().replace(/^\+/, "").replace(/%$/, "");
  return t === "" ? NaN : Number(t);
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]/g, "");

type Proj = { label: string; value: number }[];
/** First projection whose label matches, else the first one. */
const pick = (p: Proj, ...re: RegExp[]) => (p.find((x) => re.some((r) => r.test(x.label))) ?? p[0])?.value;
const find = (p: Proj, ...re: RegExp[]) => p.find((x) => re.some((r) => r.test(x.label)))?.value;
const total = (p: Proj) => p.reduce((a, x) => a + x.value, 0);

/** Unabated market name -> our market key and the projection inputs it needs. */
const MAP: Record<string, (p: Proj, line: number) => [string, Record<string, number | undefined>] | null> = {
  // NFL
  passingyards: (p) => ["pass_yds", { pass_yds: pick(p, /yd/i), pass_cmp: find(p, /comp|cmp/i) }],
  passingcompletions: (p) => ["pass_cmp", { pass_cmp: pick(p, /comp|cmp/i) }],
  passcompletions: (p) => ["pass_cmp", { pass_cmp: pick(p, /comp|cmp/i) }],
  rushingyards: (p) => ["rush_yds", { rush_yds: pick(p, /yd/i), rush_att: find(p, /rush|att|car/i) }],
  rushingattempts: (p) => ["rush_att", { rush_att: pick(p, /rush|att|car/i) }],
  receivingyards: (p) => ["rec_yds", { rec_yds: pick(p, /yd/i), rec: find(p, /^rec|catch/i) }],
  receptions: (p) => ["rec", { rec: pick(p, /^rec|catch/i) }],
  anytimetouchdownscorer: (p, line) => [line >= 1.5 ? "two_td" : "anytime_td", { rush_td: pick(p, /td/i), rec_td: 0 }],
  anytimetd: (p, line) => [line >= 1.5 ? "two_td" : "anytime_td", { rush_td: pick(p, /td/i), rec_td: 0 }],
  // NBA
  points: (p) => ["pts", { pts: pick(p, /^p/i) }],
  rebounds: (p) => ["reb", { reb: pick(p, /^r/i) }],
  assists: (p) => ["ast", { ast: pick(p, /^a/i) }],
  threepointersmade: (p) => ["fg3m", { fg3m: pick(p, /3|three/i) }],
  threes: (p) => ["fg3m", { fg3m: pick(p, /3|three/i) }],
  blocks: (p) => ["blk", { blk: pick(p, /bl/i) }],
  steals: (p) => ["stl", { stl: pick(p, /st/i) }],
  turnovers: (p) => ["tov", { tov: pick(p, /t/i) }],
  // combos: the total is what gets priced, so put it all on the first stat
  pointsassists: (p) => ["pa", { pts: total(p), ast: 0 }],
  pointsandassists: (p) => ["pa", { pts: total(p), ast: 0 }],
  pointsrebounds: (p) => ["pr", { pts: total(p), reb: 0 }],
  pointsandrebounds: (p) => ["pr", { pts: total(p), reb: 0 }],
  pointsreboundsassists: (p) => ["pra", { pts: total(p), reb: 0, ast: 0 }],
  pointsreboundsandassists: (p) => ["pra", { pts: total(p), reb: 0, ast: 0 }],
  reboundsassists: (p) => ["ra", { reb: total(p), ast: 0 }],
  reboundsandassists: (p) => ["ra", { reb: total(p), ast: 0 }],
  stealsblocks: (p) => ["sb", { stl: total(p), blk: 0 }],
  stealsandblocks: (p) => ["sb", { stl: total(p), blk: 0 }],
  doubledouble: (p) => ["dd", { pts: find(p, /^p/i), reb: find(p, /^r/i), ast: find(p, /^a/i) }],
  tripledouble: (p) => ["td", { pts: find(p, /^p/i), reb: find(p, /^r/i), ast: find(p, /^a/i) }],
};
const ALIAS: Record<string, string> = {
  rushattempts: "rushingattempts", rushatt: "rushingattempts", passyds: "passingyards", passcomp: "passingcompletions", rushyds: "rushingyards", recyds: "receivingyards", recs: "receptions", completions: "passingcompletions", recyards: "receivingyards", rushyards: "rushingyards", passyards: "passingyards",
  ptsast: "pointsassists", pa: "pointsassists", ptsreb: "pointsrebounds", pr: "pointsrebounds", ptsrebast: "pointsreboundsassists", pra: "pointsreboundsassists",
  rebast: "reboundsassists", ra: "reboundsassists", stlblk: "stealsblocks", "3pointersmade": "threepointersmade", "3ptmade": "threepointersmade", threepointers: "threepointersmade",
};
const mapFor = (market: string): (typeof MAP)[string] | undefined => { const k = norm(market).replace(/\+/g, ""); return MAP[k] ?? MAP[ALIAS[k] ?? ""]; };

/** Read the Chrome CSV and price every line with our model. One row per player / market / line. */
export function runAudit(text: string, sim: SimSettings): { lines: AuditLine[]; sport: Sport | null; error?: string } {
  const rows = parseCsv(text);
  const hi = rows.findIndex((r) => r.map((c) => c.trim().toLowerCase()).includes("fair_over"));
  if (hi < 0) return { lines: [], sport: null, error: "This doesn't look like the audit CSV: no fair_over column. Use the Chrome prompt on this page." };
  const head = rows[hi].map((c) => c.trim().toLowerCase());
  const col = (r: string[], k: string) => { const i = head.indexOf(k); return i < 0 ? "" : (r[i] ?? "").trim(); };
  const seen = new Set<string>();
  const lines: AuditLine[] = [];
  let sport: Sport | null = null;
  for (const r of rows.slice(hi + 1)) {
    if (r.map((c) => c.trim().toLowerCase()).includes("fair_over")) continue; // repeated header between CSV blocks
    const theirs = num(col(r, "fair_over"));
    const line = num(col(r, "line"));
    const market = col(r, "market"), player = col(r, "player");
    if (!market || !player || !Number.isFinite(theirs) || !Number.isFinite(line)) continue;
    const key = `${market}|${player}|${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sp = (col(r, "sport").toUpperCase() || "NFL") as Sport;
    sport ??= sp;
    const proj: Proj = [1, 2, 3]
      .map((i) => ({ label: col(r, `proj_${i}_label`), value: num(col(r, `proj_${i}`)) }))
      .filter((x) => Number.isFinite(x.value));
    const pos = col(r, "position");
    const base = { sport: sp, market, player, pos, team: col(r, "team"), proj: proj.map((x) => `${x.label} ${x.value}`.trim()).join(" · "), line, theirs };
    const f = mapFor(market);
    const mapped = f && proj.length ? f(proj, line) : null;
    const def = mapped ? MARKET_BY_KEY[mapped[0]] : undefined;
    if (!mapped || !def) { lines.push({ ...base, marketKey: "", ours: null, diff: null, note: !f ? "market not priced on our site" : "no projection in CSV" }); continue; }
    const model = buildModel(sp, def, mapped[1], {}, sim, `audit:${player}`, pos);
    if (!model) { lines.push({ ...base, marketKey: def.key, ours: null, diff: null, note: "missing projection inputs" }); continue; }
    const p = def.binary ? model.at(line).over : noPushProbs(model.at(line)).over;
    lines.push({ ...base, marketKey: def.key, ours: Math.round(probToAmerican(p)), diff: (p - americanToProb(theirs)) * 100,
      ...(WHOLE_PCT.includes(def.key) ? { sameWhole: Math.round(p * 100) === Math.round(americanToProb(theirs) * 100) } : {}) });
  }
  return { lines, sport };
}

export function summarize(lines: AuditLine[]): MarketSummary[] {
  const by = new Map<string, AuditLine[]>();
  for (const l of lines) by.set(l.market, [...(by.get(l.market) ?? []), l]);
  return [...by.entries()].map(([market, ls]) => {
    const d = ls.filter((l) => l.diff != null).map((l) => Math.abs(l.diff!));
    const whole = ls.filter((l) => l.sameWhole != null);
    return { market, same: whole.length ? whole.filter((l) => l.sameWhole).length : null, n: d.length, avg: d.length ? d.reduce((a, x) => a + x, 0) / d.length : 0, worst: d.length ? Math.max(...d) : 0, skipped: ls.length - d.length };
  }).sort((a, b) => b.worst - a.worst);
}

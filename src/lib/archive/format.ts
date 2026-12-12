import type { ProjectionRow } from "@/store/app";
import type { Sport } from "@/lib/types";
import { simulateNbaPlayer, seedFor, simKey } from "@/lib/nbaSim/engine";
import { nbaSimPosition } from "@/lib/nbaSim/params";

/** Unabated's NBA upload template (projections-nba.csv). */
export const UNABATED_NBA_HEADER = [
  "id", "name", "first_name", "last_name", "position", "team", "three_pointers_made", "assists", "blocks",
  "double_double", "points", "rebounds", "steals", "triple_double", "turnovers", "fd_points", "dk_points",
] as const;

const TEAM_FIX: Record<string, string> = { PHO: "PHX", GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", BRK: "BKN", CHO: "CHA", WSH: "WAS" };

/** PG/SG -> G, SF/PF -> F, C -> C; combos joined with "-" (SG/SF -> G-F, PF/C -> F-C). */
export function unabatedPosition(pos?: string): string {
  if (!pos) return "";
  const out: string[] = [];
  for (const p of pos.toUpperCase().split(/[\/\-, ]+/)) {
    const g = p === "PG" || p === "SG" || p === "G" ? "G" : p === "SF" || p === "PF" || p === "F" ? "F" : p === "C" ? "C" : "";
    if (g && !out.includes(g)) out.push(g);
  }
  return out.join("-");
}

/** Wall-clock parts of an instant in US Eastern time. */
function etParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const o = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  return { y: o.year, mo: o.month, d: o.day, h: o.hour, mi: o.minute };
}
/** The instant whose US Eastern wall clock reads y-m-d h:mi. */
function fromEt(y: number, m: number, d: number, h: number, mi: number): Date {
  let t = Date.UTC(y, m - 1, d, h + 5, mi); // EST guess
  for (let i = 0; i < 2; i++) {
    const p = etParts(new Date(t));
    const diff = Date.UTC(Number(p.y), Number(p.mo) - 1, Number(p.d), Number(p.h), Number(p.mi)) - Date.UTC(y, m - 1, d, h, mi);
    t -= diff;
  }
  return new Date(t);
}

/**
 * Archive name from the upload time, matching the files you upload to Unabated:
 * NBA "projections-nba (12-11-2026, 4-57 PM).csv" (your local time),
 * NFL/CFB "projections-nfl_unabated_2026-12-12_1210ET.csv" (Eastern time).
 */
export function archiveFileName(sport: Sport, when: string | Date): string {
  const d = new Date(when);
  if (sport !== "NBA") {
    const e = etParts(d);
    return `projections-${sport.toLowerCase()}_unabated_${e.y}-${e.mo}-${e.d}_${e.h}${e.mi}ET.csv`;
  }
  const p2 = (n: number) => String(n).padStart(2, "0");
  const h = d.getHours() % 12 || 12;
  return `projections-${sport.toLowerCase()} (${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${d.getFullYear()}, ${h}-${p2(d.getMinutes())} ${d.getHours() < 12 ? "AM" : "PM"}).csv`;
}

/** Local upload time from a file named like archiveFileName(), else null. */
export function parseArchiveFileName(name: string): { sport: Sport; date: Date } | null {
  const e = name.match(/projections-(nba|nfl|cfb)[_-]unabated[_-](\d{4})-(\d{2})-(\d{2})[_-](\d{2})(\d{2})ET/i);
  if (e) return { sport: e[1].toUpperCase() as Sport, date: fromEt(Number(e[2]), Number(e[3]), Number(e[4]), Number(e[5]), Number(e[6])) };
  const m = name.match(/projections-(nba|nfl|cfb)\s*\((\d{1,2})-(\d{1,2})-(\d{4}),\s*(\d{1,2})-(\d{2})\s*(AM|PM)\)/i);
  if (!m) return null;
  let h = Number(m[5]) % 12;
  if (m[7].toUpperCase() === "PM") h += 12;
  return { sport: m[1].toUpperCase() as Sport, date: new Date(Number(m[4]), Number(m[2]) - 1, Number(m[3]), h, Number(m[6])) };
}

/**
 * Fill double-double / triple-double chances that a file doesn't carry (Unabated's template writes 0)
 * by simulating each player's game from his points, rebounds and assists.
 * Returns the rows plus how many were filled.
 */
export function fillDoubles(rows: ProjectionRow[]): { rows: ProjectionRow[]; simulated: number } {
  let simulated = 0;
  const out = rows.map((r) => {
    const v = r.values ?? {};
    if (v.dd != null && v.td != null) return r;
    if (!v.pts && !v.reb && !v.ast) return r;
    const means = { pts: v.pts, reb: v.reb, ast: v.ast, blk: v.blk, stl: v.stl, tov: v.tov, fg3m: v.fg3m };
    const pos = nbaSimPosition(unabatedPosition(r.pos).replace("G-F", "GF").replace("F-C", "FC") || "F");
    const sim = simulateNbaPlayer({ position: pos, means, nSims: 10000, seed: seedFor(simKey(pos, means)) });
    simulated++;
    return { ...r, values: { ...v, dd: v.dd ?? sim.doubleDouble, td: v.td ?? sim.tripleDouble } };
  });
  return { rows: out, simulated };
}

const r2 = (x: number) => { const v = Math.round(x * 100) / 100; return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, ""); };
const r4 = (x: number) => String(Math.round(x * 10000) / 10000);

/** One Unabated-template row per player; DD/TD as probabilities (0–1). */
export function toUnabatedNba(rows: ProjectionRow[]): Record<(typeof UNABATED_NBA_HEADER)[number], string>[] {
  return rows.map((r) => {
    const v = r.values ?? {};
    const g = (k: string) => v[k] ?? 0;
    const [first, ...rest] = r.name.trim().split(/\s+/);
    const team = (r.team ?? "").toUpperCase();
    const fd = g("pts") + 1.2 * g("reb") + 1.5 * g("ast") + 3 * g("stl") + 3 * g("blk") - g("tov");
    const dk = g("pts") + 0.5 * g("fg3m") + 1.25 * g("reb") + 1.5 * g("ast") + 2 * g("stl") + 2 * g("blk") - 0.5 * g("tov") + 1.5 * g("dd") + 3 * g("td");
    return {
      id: "0", name: r.name.trim(), first_name: first ?? "", last_name: rest.join(" "), position: unabatedPosition(r.pos), team: TEAM_FIX[team] ?? team,
      three_pointers_made: r2(g("fg3m")), assists: r2(g("ast")), blocks: r2(g("blk")), double_double: r4(g("dd")), points: r2(g("pts")),
      rebounds: r2(g("reb")), steals: r2(g("stl")), triple_double: r4(g("td")), turnovers: r2(g("tov")), fd_points: r2(fd), dk_points: r2(dk),
    };
  });
}

export function toCsv(header: readonly string[], rows: Record<string, string>[]): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [header.join(","), ...rows.map((r) => header.map((h) => esc(r[h] ?? "")).join(","))].join("\n");
}

/** Unabated's NFL/CFB upload template (projections-nfl.csv). */
export const UNABATED_NFL_HEADER = [
  "id", "name", "first_name", "last_name", "position", "team", "rushing_attempts", "rushing_yards", "longest_rush", "passing_attempts",
  "passing_completions", "passing_yards", "passing_touchdowns", "longest_pass_completion", "interceptions_thrown", "rushing_and_receiving_yards",
  "receptions", "receiving_yards", "longest_reception", "tackles_and_assists", "defensive_interceptions", "sacks", "extra_points_made",
  "field_goals_made", "total_kicking_points", "passing_and_rushing_yards", "anytime_touchdown_scorer",
] as const;

const NFL_COL: Partial<Record<(typeof UNABATED_NFL_HEADER)[number], string>> = {
  rushing_attempts: "rush_att", rushing_yards: "rush_yds", longest_rush: "rush_long", passing_attempts: "pass_att", passing_completions: "pass_cmp",
  passing_yards: "pass_yds", passing_touchdowns: "pass_td", longest_pass_completion: "pass_long", interceptions_thrown: "pass_int", receptions: "rec",
  receiving_yards: "rec_yds", longest_reception: "rec_long", tackles_and_assists: "tkl_ast", sacks: "sacks", field_goals_made: "fgm", total_kicking_points: "kick_pts",
};

/** One Unabated NFL-template row per player (blank where there's no projection, like Unabated's own file). */
export function toUnabatedNfl(rows: ProjectionRow[]): Record<string, string>[] {
  const f = (x: number | undefined, d = 1) => (x == null ? "" : x.toFixed(d));
  return rows.map((r) => {
    const v = r.values ?? {};
    const [first, ...rest] = r.name.trim().split(/\s+/);
    const o: Record<string, string> = { id: r.srcId ?? "0", name: r.name.trim(), first_name: first ?? "", last_name: rest.join(" "), position: r.pos ?? "", team: (r.team ?? "").toUpperCase() };
    for (const [col, key] of Object.entries(NFL_COL)) o[col] = f(v[key], key === "pass_td" || key === "pass_int" ? 2 : 1);
    const sum = (a?: number, b?: number) => (a == null && b == null ? undefined : (a ?? 0) + (b ?? 0));
    o.rushing_and_receiving_yards = f(sum(v.rush_yds, v.rec_yds));
    o.passing_and_rushing_yards = v.pass_yds != null ? f(sum(v.pass_yds, v.rush_yds)) : "";
    o.anytime_touchdown_scorer = f(sum(v.rush_td, v.rec_td), 2);
    return o;
  });
}

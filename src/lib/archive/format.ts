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

/** "projections-nba (12-11-2026, 4-57 PM).csv" for a local date/time, like the files you upload to Unabated. */
export function archiveFileName(sport: Sport, when: string | Date): string {
  const d = new Date(when);
  const p2 = (n: number) => String(n).padStart(2, "0");
  const h = d.getHours() % 12 || 12;
  return `projections-${sport.toLowerCase()} (${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${d.getFullYear()}, ${h}-${p2(d.getMinutes())} ${d.getHours() < 12 ? "AM" : "PM"}).csv`;
}

/** Local upload time from a file named like archiveFileName(), else null. */
export function parseArchiveFileName(name: string): { sport: Sport; date: Date } | null {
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

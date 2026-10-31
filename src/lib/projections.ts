import Papa from "papaparse";
import { STATS } from "./markets";
import type { Player, Sport, Team } from "./types";
import type { ProjectionRow, ProjectionSet } from "@/store/app";

// ---------- parsing ----------
export interface ParsedFile { columns: string[]; rows: Record<string, string>[] }

export async function parseFile(file: File): Promise<ParsedFile> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: false });
    const columns = rows.length ? Object.keys(rows[0]) : [];
    return { columns, rows: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")]))) };
  }
  const text = await file.text();
  return parseCsvText(text);
}

export function parseCsvText(text: string): ParsedFile {
  const res = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() });
  return { columns: res.meta.fields ?? [], rows: res.data };
}

// ---------- mapping ----------
export interface TargetField { key: string; label: string; required?: boolean; kind: "id" | "stat" | "sd" | "other" }

export function targetFields(sport: Sport): TargetField[] {
  const f: TargetField[] = [
    { key: "player", label: "Player name", required: true, kind: "id" },
    { key: "first_name", label: "First name (if split)", kind: "id" },
    { key: "last_name", label: "Last name (if split)", kind: "id" },
    { key: "team", label: "Team", kind: "id" },
    { key: "opp", label: "Opponent", kind: "id" },
    { key: "pos", label: "Position", kind: "id" },
    { key: "minutes", label: sport === "NBA" ? "Minutes" : "Snaps", kind: "other" },
  ];
  for (const s of STATS[sport]) f.push({ key: s.key, label: s.label, kind: "stat" });
  if (sport !== "NBA") f.push({ key: "anytime_td", label: "Total TDs (anytime TD mean)", kind: "stat" });
  for (const s of STATS[sport]) f.push({ key: `sd_${s.key}`, label: `${s.label} — std dev`, kind: "sd" });
  return f;
}

const SYNONYMS: Record<string, string[]> = {
  player: ["player", "name", "player name", "playername", "full name"],
  first_name: ["first_name", "first", "firstname", "first name"],
  last_name: ["last_name", "last", "lastname", "last name"],
  team: ["team", "tm", "team abbr", "teamabbr"],
  opp: ["opp", "opponent", "vs", "opp team"],
  pos: ["pos", "position"],
  minutes: ["min", "mins", "minutes", "snaps", "proj min"],
  pts: ["pts", "points", "pt"],
  reb: ["reb", "rebounds", "trb", "reb total"],
  ast: ["ast", "assists"],
  fg3m: ["3pm", "fg3m", "threes", "3-pointers made", "3ptm", "tpm"],
  stl: ["stl", "steals"],
  blk: ["blk", "blocks"],
  tov: ["to", "tov", "turnovers"],
  fga: ["fga", "field goal attempts"],
  fg3a: ["3pa", "fg3a", "3-point attempts"],
  ftm: ["ftm", "free throws made"],
  pass_yds: ["pass yds", "passing yards", "pass_yds", "passing_yards", "passyds", "py"],
  pass_td: ["pass td", "passing tds", "pass_td", "passing_touchdowns", "passtd"],
  pass_att: ["pass att", "pass attempts", "pass_att", "passing_attempts", "att"],
  pass_cmp: ["cmp", "completions", "pass_cmp", "passing_completions", "comp"],
  pass_int: ["int", "interceptions", "pass_int", "passing_interceptions"],
  rush_yds: ["rush yds", "rushing yards", "rush_yds", "rushing_yards", "ry"],
  rush_att: ["rush att", "rush attempts", "rush_att", "rushing_attempts", "carries"],
  rush_td: ["rush td", "rushing tds", "rush_td", "rushing_touchdowns"],
  rec_yds: ["rec yds", "receiving yards", "rec_yds", "receiving_yards"],
  rec: ["rec", "receptions", "receiving_receptions"],
  rec_td: ["rec td", "receiving tds", "rec_td", "receiving_touchdowns"],
  tgt: ["tgt", "targets"],
  anytime_td: ["anytime td", "anytime_td", "anytime_touchdown_scorer", "tds", "total td"],
  kick_pts: ["kicking points", "kick pts", "kick_pts"],
  fgm: ["fgm", "field goals made"],
  tkl_ast: ["tackles+assists", "tkl+ast", "tackles", "tkl_ast"],
  sacks: ["sacks", "sack"],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]/g, "");

export function autoMap(columns: string[], sport: Sport): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  for (const f of targetFields(sport)) {
    const cands = [f.key, f.label, ...(SYNONYMS[f.key] ?? [])].map(norm);
    if (f.kind === "sd") cands.push(...[`${f.key.slice(3)}sd`, `${f.key.slice(3)}_sd`, `sd${f.key.slice(3)}`].map(norm));
    const col = columns.find((c) => !used.has(c) && cands.includes(norm(c)));
    if (col) { out[f.key] = col; used.add(col); }
  }
  return out;
}

// ---------- name matching ----------
export function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "")
    .replace(/[^a-z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  const md = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false), bm = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - md); j < Math.min(b.length, i + md + 1); j++) {
      if (bm[j] || a[i] !== b[j]) continue;
      am[i] = bm[j] = true; m++; break;
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!am[i]) continue;
    while (!bm[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let l = 0;
  while (l < 4 && a[l] && a[l] === b[l]) l++;
  return jaro + l * 0.1 * (1 - jaro);
}

export function matchPlayer(
  name: string, team: string | undefined, players: Player[], teams: Record<string, Team>, aliases: Record<string, string>,
): { playerId: string | null; score: number } {
  const n = normName(name);
  const t = (team ?? "").toUpperCase().trim();
  const alias = aliases[`${n}|${t}`] ?? aliases[`${n}|`];
  if (alias) return { playerId: alias, score: 1 };
  const teamOk = (p: Player) => {
    if (!t) return true;
    const tm = teams[p.teamId];
    return tm.abbr.toUpperCase() === t || normName(tm.name).includes(normName(t));
  };
  let best: Player | null = null, bestScore = 0;
  for (const p of players) {
    let s = jaroWinkler(n, normName(p.name));
    if (teamOk(p)) s += 0.03; else if (t) s -= 0.08;
    if (s > bestScore) { bestScore = s; best = p; }
  }
  if (best && bestScore >= 0.93) return { playerId: best.id, score: Math.min(1, bestScore) };
  return { playerId: null, score: bestScore };
}

export function buildRows(
  parsed: ParsedFile, mapping: Record<string, string>, sport: Sport,
  players: Player[], teams: Record<string, Team>, aliases: Record<string, string>,
): ProjectionRow[] {
  const statKeys = [...STATS[sport].map((s) => s.key), ...(sport !== "NBA" ? ["anytime_td"] : [])];
  const num = (v: string | undefined) => {
    if (v == null || v === "") return undefined;
    const x = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
    return isFinite(x) ? x : undefined;
  };
  return parsed.rows
    .map((r) => {
      const name = mapping.player ? r[mapping.player] : `${r[mapping.first_name] ?? ""} ${r[mapping.last_name] ?? ""}`;
      if (!name || !name.trim()) return null;
      const team = mapping.team ? r[mapping.team] : "";
      const values: Record<string, number> = {};
      const sds: Record<string, number> = {};
      for (const k of statKeys) {
        const v = num(mapping[k] ? r[mapping[k]] : undefined);
        if (v != null) values[k] = v;
        const sd = num(mapping[`sd_${k}`] ? r[mapping[`sd_${k}`]] : undefined);
        if (sd != null && sd > 0) sds[k] = sd;
      }
      // an "anytime TD" column (total TDs) without separate rush/rec TDs
      if (values.anytime_td != null && values.rush_td == null && values.rec_td == null) {
        values.rush_td = values.anytime_td;
        values.rec_td = 0;
      }
      delete values.anytime_td;
      const m = matchPlayer(name, team, players, teams, aliases);
      return {
        playerId: m.playerId, matchScore: m.score, name: name.trim(), team: (team ?? "").trim(),
        opp: mapping.opp ? r[mapping.opp] : undefined, pos: mapping.pos ? r[mapping.pos] : undefined,
        minutes: num(mapping.minutes ? r[mapping.minutes] : undefined), values, sds,
      } as ProjectionRow;
    })
    .filter((x): x is ProjectionRow => x != null);
}

// ---------- resolution (incl. blends) ----------
export interface ResolvedProj { values: Record<string, number>; sds: Record<string, number> }

export function resolveSet(setId: string | null | undefined, sets: ProjectionSet[], depth = 0): Record<string, ResolvedProj> {
  const set = sets.find((s) => s.id === setId);
  if (!set || depth > 3) return {};
  if (set.blend?.length) {
    const parts = set.blend.map((b) => ({ w: b.weight, data: resolveSet(b.setId, sets, depth + 1) })).filter((p) => p.w > 0);
    const out: Record<string, ResolvedProj> = {};
    const ids = new Set(parts.flatMap((p) => Object.keys(p.data)));
    for (const id of ids) {
      const values: Record<string, number> = {};
      const sds: Record<string, number> = {};
      const keys = new Set(parts.flatMap((p) => Object.keys(p.data[id]?.values ?? {})));
      for (const k of keys) {
        let w = 0, v = 0, sdw = 0, sd = 0;
        for (const p of parts) {
          const x = p.data[id]?.values[k];
          if (x == null) continue;
          w += p.w; v += p.w * x;
          const s = p.data[id]?.sds[k];
          if (s != null) { sdw += p.w; sd += p.w * s; }
        }
        if (w > 0) values[k] = v / w;
        if (sdw > 0) sds[k] = sd / sdw;
      }
      out[id] = { values, sds };
    }
    return out;
  }
  const out: Record<string, ResolvedProj> = {};
  for (const r of set.rows) if (r.playerId) out[r.playerId] = { values: r.values, sds: r.sds };
  return out;
}

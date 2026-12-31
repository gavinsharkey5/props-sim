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
  const clean = text.replace(/^\uFEFF/, "").trim();
  const raw = Papa.parse<string[]>(clean, { header: false, skipEmptyLines: true }).data;
  if (!raw.length) return { columns: [], rows: [] };
  let header = raw[0].map((h) => h.trim());
  let body = raw.slice(1);
  // Two-row headers (e.g. FantasyPros: a group row "Passing / Rushing / Receiving" above "ATT, YDS, TD").
  if (isGroupRow(header) && raw.length > 1) {
    let group = "";
    header = raw[1].map((h, i) => {
      const g = (raw[0][i] ?? "").trim();
      if (g) group = g;
      const name = h.trim();
      return group && !PLAIN_GROUP.test(group) ? `${group} ${name}` : name;
    });
    body = raw.slice(2);
  }
  // de-duplicate column names
  const seen: Record<string, number> = {};
  header = header.map((h) => {
    const n = (seen[h] = (seen[h] ?? 0) + 1);
    return n > 1 ? `${h} (${n})` : h;
  });
  const rows = body.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
  return { columns: header, rows };
}

/** Group labels that say nothing about the stat, so its column keeps its own name. */
const PLAIN_GROUP = /^(projection|projected stats|scoring)$/i;

/** A header row that is mostly blank with a few group labels (and no player/name column). */
function isGroupRow(cells: string[]) {
  const filled = cells.filter((c) => c.trim() !== "");
  const hasName = cells.some((c) => /^(name|player|player name)$/i.test(c.trim()));
  return !hasName && filled.length > 0 && filled.length <= cells.length / 2;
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
  if (sport === "NBA") {
    f.push({ key: "dd", label: "Double-Double probability", kind: "stat" });
    f.push({ key: "td", label: "Triple-Double probability", kind: "stat" });
  }
  for (const s of STATS[sport]) f.push({ key: `sd_${s.key}`, label: `${s.label} — std dev`, kind: "sd" });
  return f;
}

const SYNONYMS: Record<string, string[]> = {
  player: ["player", "name", "player name", "playername", "full name"],
  // note: "minutes" also matches NBA DFS exports; "3pm"/"to"/"3pa" cover SaberSim/DFS-style NBA files
  first_name: ["first_name", "first", "firstname", "first name"],
  last_name: ["last_name", "last", "lastname", "last name"],
  team: ["team", "tm", "team abbr", "teamabbr"],
  opp: ["opp", "opponent", "vs", "opp team"],
  pos: ["pos", "position"],
  minutes: ["min", "mins", "minutes", "snaps", "proj min"],
  pts: ["pts", "points", "pt"],
  reb: ["reb", "rebounds", "trb", "reb total"],
  ast: ["ast", "assists"],
  fg3m: ["3pm", "fg3m", "threes", "3-pointers made", "3ptm", "tpm", "three_pointers_made"],
  dd: ["dd", "double_double", "double double", "dd%"],
  td: ["td", "triple_double", "triple double", "td%"],
  stl: ["stl", "steals"],
  blk: ["blk", "blocks"],
  tov: ["to", "tov", "turnovers"],
  fga: ["fga", "field goal attempts"],
  fg3a: ["3pa", "fg3a", "3-point attempts"],
  ftm: ["ftm", "free throws made"],
  pass_yds: ["pyds", "pass yds", "passing yards", "pass_yds", "passing_yards", "passyds", "py", "passing yds"],
  pass_td: ["ptd", "pass td", "passing tds", "pass_td", "passing_touchdowns", "passtd", "passing td"],
  pass_att: ["patt", "pass att", "pass attempts", "pass_att", "passing_attempts", "passing att"],
  pass_cmp: ["pcmp", "completions", "pass_cmp", "passing_completions", "comp", "passing cmp"],
  pass_int: ["pint", "interceptions", "pass_int", "passing_interceptions", "interceptions_thrown", "passing int"],
  pass_long: ["longest completion", "longest_pass_completion", "pass_long"],
  rush_yds: ["ruyds", "rush yds", "rushing yards", "rush_yds", "rushing_yards", "ry", "rushing yds"],
  rush_att: ["ruatt", "rush att", "rush attempts", "rush_att", "rushing_attempts", "carries", "rushing att"],
  rush_td: ["rutd", "rush td", "rushing tds", "rush_td", "rushing_touchdowns", "rushing td"],
  rush_long: ["longest rush", "longest_rush", "rush_long"],
  rec_yds: ["recyds", "rec yds", "receiving yards", "rec_yds", "receiving_yards", "receiving yds"],
  rec: ["receptions", "receiving_receptions", "receiving rec"],
  rec_td: ["rectd", "rec td", "receiving tds", "rec_td", "receiving_touchdowns", "receiving td"],
  rec_long: ["longest reception", "longest_reception", "rec_long"],
  tgt: ["tgt", "targets"],
  anytime_td: ["anytime td", "anytime_td", "anytime_touchdown_scorer", "tds", "total td"],
  kick_pts: ["kicking points", "kick pts", "kick_pts", "total_kicking_points"],
  fgm: ["fgm", "field goals made", "field_goals_made"],
  tkl_ast: ["tackles+assists", "tkl+ast", "tackles", "tkl_ast", "tackles_and_assists"],
  sacks: ["sacks", "sack"],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]/g, "");

export function autoMap(columns: string[], sport: Sport): Record<string, string> {
  const out: Record<string, string> = {};
  // a SACK column beside SACKYDS is sacks a QB takes, not sacks a defender makes
  const used = new Set<string>(columns.some((c) => norm(c) === "sackyds") ? columns.filter((c) => norm(c) === "sack") : []);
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

const TEAM_ALIASES: Record<string, string> = { CLV: "CLE", BLT: "BAL", HST: "HOU", ARZ: "ARI", JAC: "JAX", WSH: "WAS", LA: "LAR", GS: "GSW", NO: "NO", NY: "NYK", SA: "SAS", PHO: "PHX", BRK: "BKN", CHO: "CHA", NOR: "NOP", UTAH: "UTA" };
export function teamAlias(t: string) {
  return TEAM_ALIASES[t] ?? t;
}

export function matchPlayer(
  name: string, team: string | undefined, players: Player[], teams: Record<string, Team>, aliases: Record<string, string>,
): { playerId: string | null; score: number } {
  const n = normName(name);
  const t = teamAlias((team ?? "").toUpperCase().trim());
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
  // an exact name with an unfamiliar team code (e.g. a site's own abbreviations) still matches if only one player has it
  const exact = players.filter((p) => normName(p.name) === n);
  if (exact.length === 1) return { playerId: exact[0].id, score: 0.95 };
  return { playerId: null, score: bestScore };
}

export function buildRows(
  parsed: ParsedFile, mapping: Record<string, string>, sport: Sport,
  players: Player[], teams: Record<string, Team>, aliases: Record<string, string>,
): ProjectionRow[] {
  const statKeys = [...STATS[sport].map((s) => s.key), ...(sport !== "NBA" ? ["anytime_td"] : ["dd", "td"])];
  const num = (v: string | undefined) => {
    if (v == null || v === "") return undefined;
    const x = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
    return isFinite(x) ? x : undefined;
  };
  // files that spell teams out ("Texas Longhorns") are saved with our abbreviation, like every other file
  const byFullName = new Map(Object.values(teams).map((t) => [normName(t.name), t]));
  const abbr = (t: string | undefined) => byFullName.get(normName(t ?? ""))?.abbr ?? t;
  const spelledOut = new Set(parsed.rows.map((r) => (mapping.team ? byFullName.get(normName(r[mapping.team] ?? ""))?.id : undefined)));
  const rows = parsed.rows
    .map((r) => {
      const name = mapping.player ? r[mapping.player] : `${r[mapping.first_name] ?? ""} ${r[mapping.last_name] ?? ""}`;
      if (!name || !/[a-z]/i.test(name)) return null; // blank or junk rows (e.g. a trailing row of column numbers)
      const team = mapping.team ? r[mapping.team] : "";
      const values: Record<string, number> = {};
      const sds: Record<string, number> = {};
      for (const k of statKeys) {
        const v = num(mapping[k] ? r[mapping[k]] : undefined);
        if (v != null && v > 0) values[k] = (k === "dd" || k === "td") && v > 1 ? v / 100 : v; // 0 / blank = not projected; DD/TD given in % -> prob
        const sd = num(mapping[`sd_${k}`] ? r[mapping[`sd_${k}`]] : undefined);
        if (sd != null && sd > 0) sds[k] = sd;
      }
      // an "anytime TD" column (total TDs) without separate rush/rec TDs
      if (values.anytime_td != null && values.rush_td == null && values.rec_td == null) {
        values.rush_td = values.anytime_td;
        values.rec_td = 0;
      }
      delete values.anytime_td;
      if (!Object.keys(values).length) return null; // nothing projected for this player
      const alias = aliases[`${normName(name)}|${(abbr(team) ?? "").toUpperCase().trim()}`];
      let m = alias ? { playerId: alias, score: 1 } : matchPlayer(name, team, players, teams, aliases);
      // same name at another school: the file spells out this player's team, and it isn't the one on this row.
      // Players missing from ESPN's roster (id "CFB-x-...") sit under the home team, so for them the opponent counts too.
      const theirs = m.score < 1 ? players.find((p) => p.id === m.playerId)?.teamId : undefined;
      const rowTeams = [team, m.playerId?.startsWith(`${sport}-x-`) && mapping.opp ? r[mapping.opp] : ""].map((t) => byFullName.get(normName(t ?? ""))?.id);
      if (theirs && spelledOut.has(theirs) && !rowTeams.includes(theirs)) m = { playerId: null, score: 0 };
      const idCol = parsed.columns.find((c) => c.toLowerCase() === "id");
      const srcId = idCol && r[idCol] && r[idCol] !== "0" ? String(r[idCol]) : undefined;
      return {
        srcId,
        playerId: m.playerId, matchScore: m.score, name: name.trim(), team: (abbr(team) ?? "").trim(),
        opp: mapping.opp ? abbr(r[mapping.opp]) : undefined, pos: mapping.pos ? r[mapping.pos] : undefined,
        minutes: num(mapping.minutes ? r[mapping.minutes] : undefined), values, sds,
      } as ProjectionRow;
    })
    .filter((x): x is ProjectionRow => x != null);
  if (sport === "CFB") matchFormalNames(rows, players, teams);
  return rows;
}

/**
 * College files can use a formal first name ("Hilton Alexander" for Deuce Alexander). A row still without a match takes the
 * player with the same team, last name and position, if no other row has him and there is only one such row and player.
 */
function matchFormalNames(rows: ProjectionRow[], players: Player[], teams: Record<string, Team>) {
  const key = (name: string, team: string | undefined, pos: string | undefined) =>
    team && pos ? `${normName(name).split(" ").pop()}|${team.toUpperCase()}|${pos.toUpperCase()}` : null;
  const taken = new Set(rows.map((r) => r.playerId));
  const open = rows.filter((r) => !r.playerId);
  for (const r of open) {
    const k = key(r.name, r.team, r.pos);
    if (!k || open.filter((x) => key(x.name, x.team, x.pos) === k).length > 1) continue;
    const hits = players.filter((p) => !taken.has(p.id) && key(p.name, teams[p.teamId]?.abbr, p.pos) === k);
    if (hits.length === 1) { r.playerId = hits[0].id; r.matchScore = 0.9; }
  }
}

/** A match score the review step gives a row someone set by hand, including "no match". */
export const BY_HAND = 0.5;

/**
 * Links rows that had no match when the file was uploaded. Only players with odds are on the slate, so someone whose odds
 * came later (Tidjane Salaun, 12/31/2026) had nobody to match. Rows already linked, or left out by hand, never change, and
 * a new link needs the same team, or the exact name. Returns the same list when there is nothing new.
 */
export function relinkRows(rows: ProjectionRow[], sport: Sport, players: Player[], teams: Record<string, Team>, aliases: Record<string, string>): ProjectionRow[] {
  const taken = new Set(rows.map((r) => r.playerId));
  const free = players.filter((p) => !taken.has(p.id));
  if (!free.length) return rows;
  const byId = new Map(free.map((p) => [p.id, p]));
  const code = (t: string | undefined) => teamAlias((t ?? "").toUpperCase().trim());
  const found = new Map<string, { i: number; score: number; fit: number }>(); // player -> the row that fits best
  rows.forEach((r, i) => {
    if (r.playerId || r.matchScore === BY_HAND) return;
    const m = matchPlayer(r.name, r.team, free, teams, aliases);
    const p = m.playerId ? byId.get(m.playerId) : undefined;
    if (!p) return;
    const theirs = code(teams[p.teamId]?.abbr), exact = normName(p.name) === normName(r.name);
    // players missing from ESPN's roster (id "NBA-x-...") sit under the home team, which can be the opponent.
    // College names repeat across schools, so there the exact name alone isn't enough.
    const ok = !r.team || code(r.team) === theirs || (exact && (sport !== "CFB" || (p.id.startsWith(`${sport}-x-`) && code(r.opp) === theirs)));
    const fit = m.score + (exact ? 1 : 0); // scores stop at 1, so a near name can tie with the exact one
    if (ok && fit > (found.get(p.id)?.fit ?? 0)) found.set(p.id, { i, score: m.score, fit });
  });
  if (!found.size) return rows;
  const out = [...rows];
  for (const [playerId, { i, score }] of found) out[i] = { ...rows[i], playerId, matchScore: score };
  return out;
}

/** One sport's files with late players linked (see relinkRows). The saved files don't change. */
export function linkSets(sets: ProjectionSet[], sport: Sport, slate: { players: Record<string, Player>; teams: Record<string, Team> } | undefined, aliases: Record<string, string>): ProjectionSet[] {
  if (!slate) return sets;
  const players = Object.values(slate.players);
  return sets.map((s) => {
    if (s.sport !== sport || !s.rows.length) return s;
    const rows = relinkRows(s.rows, sport, players, slate.teams, aliases);
    return rows === s.rows ? s : { ...s, rows };
  });
}

// ---------- resolution (incl. blends) ----------
export interface ResolvedProj { values: Record<string, number>; sds: Record<string, number>; minutes?: number; pos?: string }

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
      let mw = 0, mv = 0;
      for (const p of parts) { const m = p.data[id]?.minutes; if (m != null) { mw += p.w; mv += p.w * m; } }
      out[id] = { values, sds, minutes: mw > 0 ? mv / mw : undefined, pos: parts.map((p) => p.data[id]?.pos).find(Boolean) };
    }
    return out;
  }
  const out: Record<string, ResolvedProj> = {};
  for (const r of set.rows) if (r.playerId) out[r.playerId] = { values: r.values, sds: r.sds, minutes: r.minutes, pos: r.pos };
  return out;
}

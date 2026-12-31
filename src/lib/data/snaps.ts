/**
 * NFL offensive snap counts from nflverse (ESPN's game log has none). Snap counts name players by
 * their Pro Football Reference id; the nflverse player list maps that to ESPN's.
 */
import Papa from "papaparse";
import { unstable_cache } from "next/cache";
import type { GameLog } from "../types";

const RELEASES = "https://github.com/nflverse/nflverse-data/releases/download";

export async function nflverseCsv(path: string): Promise<Record<string, string>[]> {
  const r = await fetch(`${RELEASES}/${path}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`nflverse ${r.status} for ${path}`);
  return Papa.parse<Record<string, string>>(await r.text(), { header: true, skipEmptyLines: true }).data;
}

/** When nflverse last changed a set of files, as an ISO time. */
export async function nflverseUpdated(release: string): Promise<string> {
  const r = await fetch(`${RELEASES}/${release}/timestamp.json`, { cache: "no-store" });
  if (!r.ok) throw new Error(`nflverse ${r.status} for ${release} timestamp`);
  return isoStamp(((await r.json()) as { last_updated?: string }).last_updated ?? "");
}
/** "2026-12-29 07:01:13 EST" -> an ISO time. */
export function isoStamp(s: string): string {
  const m = s.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) (EST|EDT|UTC)$/);
  if (!m) throw new Error(`unexpected nflverse timestamp "${s}"`);
  return new Date(`${m[1]}T${m[2]}${{ EST: "-05:00", EDT: "-04:00", UTC: "Z" }[m[3]]}`).toISOString();
}

/** snaps[ESPN athlete id][US Eastern date] = offensive snaps */
export type Snaps = Record<string, Record<string, number>>;

const SKILL = new Set(["QB", "RB", "FB", "WR", "TE"]);

export function parseSnaps(rows: Record<string, string>[], espnId: Record<string, string>): Snaps {
  const out: Snaps = {};
  for (const r of rows) {
    if (!SKILL.has(r.position)) continue; // a kicker's 0 offensive snaps doesn't mean he sat out
    const id = espnId[r.pfr_player_id], n = Number(r.offense_snaps);
    const d = r.pfr_game_id?.match(/^(\d{4})(\d{2})(\d{2})/); // starts with the game's date
    if (!id || !d || !r.offense_snaps || !isFinite(n)) continue;
    (out[id] ??= {})[`${d[1]}-${d[2]}-${d[3]}`] = n;
  }
  return out;
}

export const playerIds = unstable_cache(async () => {
  const ids: Record<string, string> = {};
  for (const p of await nflverseCsv("players/players.csv")) if (p.pfr_id && p.espn_id) ids[p.pfr_id] = p.espn_id;
  return ids;
}, ["nfl-pfr-espn-v1"], { revalidate: 86400, tags: ["nflverse"] });

const seasonSnaps = (season: number, hours: number) =>
  unstable_cache(async () => {
    const [rows, ids] = await Promise.all([nflverseCsv(`snap_counts/snap_counts_${season}.csv`), playerIds()]);
    return parseSnaps(rows, ids);
  }, ["nfl-snaps-v1", String(season)], { revalidate: hours * 3600, tags: ["nflverse"] })()
    .catch((e) => { console.warn(`snap counts ${season} failed`, e); return {} as Snaps; });

/** ESPN ids of players who usually play at least half the snaps (the middle game of their season), plus each team's QB with the most snaps. */
export function startersBySnaps(rows: Record<string, string>[], espnId: Record<string, string>): string[] {
  const share: Record<string, number[]> = {}, qb: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const id = espnId[r.pfr_player_id], pct = Number(r.offense_pct), n = Number(r.offense_snaps);
    if (!SKILL.has(r.position) || r.game_type === "PRE" || !id || !(n > 0)) continue;
    // a backup QB plays every snap of a fill-in start, so QBs go by season total instead
    if (r.position === "QB") { const t = (qb[r.team] ??= {}); t[id] = (t[id] ?? 0) + n; }
    else (share[id] ??= []).push(pct);
  }
  const mid = (a: number[]) => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  return [
    ...Object.keys(share).filter((id) => mid(share[id]) >= 0.5),
    ...Object.values(qb).map((t) => Object.keys(t).reduce((a, b) => (t[b] > t[a] ? b : a))),
  ];
}

export const snapStarters = (season: number) => unstable_cache(async () => {
  const [rows, ids] = await Promise.all([nflverseCsv(`snap_counts/snap_counts_${season}.csv`), playerIds()]);
  return startersBySnaps(rows, ids);
}, ["nfl-snap-starters-v1", String(season)], { revalidate: 6 * 3600, tags: ["nflverse"] })();

/** This season's and last season's snaps (the chart covers both). */
export async function nflSnaps(season: number): Promise<Snaps> {
  const [cur, prev] = await Promise.all([seasonSnaps(season, 6), seasonSnaps(season - 1, 24 * 7)]);
  const out: Snaps = { ...prev };
  for (const [id, days] of Object.entries(cur)) out[id] = { ...out[id], ...days };
  return out;
}

/** Snaps for older seasons, each kept for a month. */
export const pastSnaps = async (seasons: number[]): Promise<Snaps> => {
  const out: Snaps = {};
  for (const s of await Promise.all(seasons.map((y) => seasonSnaps(y, 24 * 30))))
    for (const [id, days] of Object.entries(s)) out[id] = { ...out[id], ...days };
  return out;
};

/** Puts snaps on each NFL game log; a game without a count is left blank, not 0. */
export function addSnaps(logs: Record<string, GameLog[]>, snaps: Snaps): Record<string, GameLog[]> {
  return Object.fromEntries(Object.entries(logs).map(([pid, l]) => {
    const mine = snaps[pid.replace("NFL-", "")];
    return [pid, l.map((g) => ({ ...g, minutes: mine?.[g.date] }))];
  }));
}

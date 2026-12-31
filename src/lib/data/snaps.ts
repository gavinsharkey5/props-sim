/**
 * NFL offensive snap counts from nflverse (ESPN's game log has none). Snap counts name players by
 * their Pro Football Reference id; the nflverse player list maps that to ESPN's.
 */
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import Papa from "papaparse";
import { unstable_cache } from "next/cache";
import type { GameLog } from "../types";

const RELEASES = "https://github.com/nflverse/nflverse-data/releases/download";

export async function nflverseCsv(path: string): Promise<Record<string, string>[]> {
  const r = await fetch(`${RELEASES}/${path}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`nflverse ${r.status} for ${path}`);
  return Papa.parse<Record<string, string>>(await r.text(), { header: true, skipEmptyLines: true }).data;
}

/** Reads a zipped file line by line, for ones too big to hold in memory. Each row carries only the columns asked for. */
export async function eachNflverseRow<K extends string>(path: string, columns: readonly K[], row: (r: Record<K, string>) => void): Promise<void> {
  const r = await fetch(`${RELEASES}/${path}`, { cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`nflverse ${r.status} for ${path}`);
  let at: number[] | undefined;
  await pipeline(Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]), createGunzip(), Papa.parse(Papa.NODE_STREAM_INPUT, { skipEmptyLines: true }), async (lines: AsyncIterable<string[]>) => {
    for await (const l of lines) {
      if (at) { row(Object.fromEntries(columns.map((c, i) => [c, l[at![i]] ?? ""])) as Record<K, string>); continue; }
      at = columns.map((c) => l.indexOf(c));
      const gone = columns.filter((_, i) => at![i] < 0);
      if (gone.length) throw new Error(`${path} has no ${gone.join(", ")}`);
    }
  });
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

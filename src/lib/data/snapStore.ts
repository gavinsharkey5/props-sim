/** Saves nflverse's snap counts to the site's storage, one file per season, so pages never wait on GitHub. Server only. */
import { readJson, updateJson, writeJson } from "../archive/server";
import { FIRST_SEASON, parseSchedule, parseSnapRows, type SnapPlayer, type SnapSeason } from "../snapCounts";
import { espnRoster, espnTeams, pool } from "./espn";
import { nflverseCsv, nflverseUpdated } from "./snaps";

const INDEX = "snaps/index.json";
const file = (season: number) => `snaps/nfl-${season}.json`;

export interface SnapIndex { seasons: Record<string, { updated: string; rows: number }> }
export const snapIndex = () => readJson<SnapIndex>(INDEX);
export const snapSeason = (season: number) => readJson<SnapSeason>(file(season));

/** The season being played, or the last one until September. */
export const currentSeason = (now = new Date()) => (now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1);

/** Why a download must not replace what's saved, or null when it's fine. */
export function badDownload(rows: number, saved = 0): string | null {
  if (!rows) return "no rows";
  return rows < saved * 0.9 ? `only ${rows} rows, ${saved} saved` : null;
}

/** ESPN's spelling of each current player's name, which is what the rest of the site shows. */
async function siteNames(): Promise<Record<string, string>> {
  const rosters = await pool(await espnTeams("NFL"), 8, (t) => espnRoster("NFL", t.id));
  return Object.fromEntries(rosters.flat().map((a) => [a.id, a.name]));
}

type Csv = Record<string, string>;
export function buildSeason(season: number, updated: string, snaps: Csv[], ids: Map<string, Csv>, games: Csv[], names: Record<string, string>): SnapSeason {
  const rows = parseSnapRows(snaps);
  const players: Record<string, SnapPlayer> = {};
  for (const r of snaps) {
    if (r.game_type !== "REG" || !r.pfr_player_id) continue;
    const p = ids.get(r.pfr_player_id);
    players[r.pfr_player_id] = { name: names[p?.espn_id ?? ""] ?? r.player, ...(p?.espn_id && { espn: p.espn_id }), ...(p?.position && { pos: p.position }) };
  }
  return { season, updated, rows, players, schedule: parseSchedule(games, season) };
}

/**
 * Loads any season not saved yet, and the current one when the source has changed. A failed, empty or cut-short download
 * leaves the saved season alone and is tried again next time.
 */
export async function runSnaps(now = new Date()) {
  const cur = currentSeason(now);
  const saved = (await snapIndex())?.seasons ?? {};
  const updated = await nflverseUpdated("snap_counts");
  const want = Array.from({ length: cur - FIRST_SEASON + 1 }, (_, i) => cur - i).filter((y) => !saved[y] || (y === cur && saved[y].updated !== updated));
  const loaded: Record<string, number> = {}, errors: Record<string, string> = {};
  if (!want.length) return { updated, loaded, errors };

  const [players, games, names] = await Promise.all([
    nflverseCsv("players/players.csv"), nflverseCsv("schedules/games.csv"),
    siteNames().catch((e) => { console.warn("ESPN names for snap counts failed", e); return {}; }),
  ]);
  const ids = new Map(players.filter((p) => p.pfr_id).map((p) => [p.pfr_id, p]));
  for (const y of want) {
    try {
      const s = buildSeason(y, updated, await nflverseCsv(`snap_counts/snap_counts_${y}.csv`), ids, games, names);
      const bad = badDownload(s.rows.length, saved[y]?.rows) ?? (Object.keys(s.schedule).length ? null : "no schedule");
      if (bad) throw new Error(bad);
      await writeJson(file(y), s);
      await updateJson<SnapIndex>(INDEX, { seasons: {} }, (i) => ({ seasons: { ...i.seasons, [y]: { updated, rows: s.rows.length } } }));
      loaded[y] = s.rows.length;
    } catch (e) {
      console.error(`snap counts ${y} not updated`, e);
      errors[y] = e instanceof Error ? e.message : String(e);
    }
  }
  return { updated, loaded, errors };
}

/** Saves nflverse's weekly targets to the site's storage, one file per season, next to the snap counts. Server only. */
import { readJson } from "../archive/server";
import { parseTargets, type TargetSeason } from "../targets";
import { runSeasons, type SnapIndex } from "./snapStore";
import { nflverseCsv } from "./snaps";

export const targetIndex = () => readJson<SnapIndex>("targets/index.json");
export const targetSeason = (season: number) => readJson<TargetSeason>(`targets/nfl-${season}.json`);

export const runTargets = (now = new Date()) => runSeasons("targets", "stats_player", now, async (updated) => {
  const pfr = new Map((await nflverseCsv("players/players.csv")).filter((p) => p.gsis_id && p.pfr_id).map((p) => [p.gsis_id, p.pfr_id]));
  return async (season) => ({ season, updated, rows: parseTargets(await nflverseCsv(`stats_player/stats_player_week_${season}.csv`), pfr) } satisfies TargetSeason);
});

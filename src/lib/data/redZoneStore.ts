/** Saves red zone plays from nflverse's play-by-play to the site's storage, one file per season, next to the snap counts. Server only. */
import { readJson } from "../archive/server";
import { PLAY_COLUMNS, redZoneCounter, type RedZoneSeason } from "../redZone";
import { runSeasons, type SnapIndex } from "./snapStore";
import { eachNflverseRow, nflverseCsv } from "./snaps";

export const redZoneIndex = () => readJson<SnapIndex>("redzone/index.json");
export const redZoneSeason = (season: number) => readJson<RedZoneSeason>(`redzone/nfl-${season}.json`);

export const runRedZone = (now = new Date()) => runSeasons("redzone", "pbp", now, async (updated) => {
  const who = new Map((await nflverseCsv("players/players.csv")).filter((p) => p.gsis_id).map((p) => [p.gsis_id, { id: p.pfr_id || p.gsis_id, name: p.display_name, pos: p.position ?? "" }]));
  return async (season) => {
    const c = redZoneCounter(who);
    await eachNflverseRow(`pbp/play_by_play_${season}.csv.gz`, PLAY_COLUMNS, c.play);
    return { season, updated, ...c.done() } satisfies RedZoneSeason;
  };
}, 2); // 2: added catches

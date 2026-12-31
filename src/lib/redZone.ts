/** NFL red zone plays by team and week, from play-by-play: passes, carries and targets from the 20-yard line in. No network here. */
import { teamKey } from "./model/parse";
import { shareSide, shareWeeks } from "./shareTable";
import { csvCell, csvNum, type GroupKey, type SnapSeason, type TeamSide, type WeekState } from "./snapCounts";

/** One player in one regular-season game he had a red zone play in. */
export interface RedZoneRow { game: string; week: number; team: string; opp: string; id: string; name: string; pos: string; pass: number; rush: number; tgt: number; rec: number }
/** `played`: weeks each team's game is in the data, since a team can go a whole game without a red zone play. */
export interface RedZoneSeason { season: number; updated: string; rows: RedZoneRow[]; played: Record<string, number[]> }
export type RedZoneShow = "all" | "rush" | "targets";
export type TeamRedZone = { team: string; season: number; weeks: WeekState[] } & Record<RedZoneShow, TeamSide>;

export const PLAY_COLUMNS = ["game_id", "week", "season_type", "home_team", "away_team", "posteam", "defteam", "yardline_100", "play_type", "two_point_attempt", "sack", "pass_attempt", "passer_player_id", "passer_player_name", "receiver_player_id", "receiver_player_name", "complete_pass", "rusher_player_id", "rusher_player_name"] as const;
export type Play = Record<(typeof PLAY_COLUMNS)[number], string>;
export type Who = Map<string, { id: string; name: string; pos: string }>; // by nflverse's player id

const filled = (v: string) => v !== "" && v !== "NA";

/** Adds plays one at a time, so a season's file never has to be in memory. Penalties that wipe out a play, sacks and two-point tries don't count. */
export function redZoneCounter(who: Who) {
  const rows = new Map<string, RedZoneRow>(), played = new Map<string, Set<number>>();
  const add = (p: Play, k: "pass" | "rush" | "tgt" | "rec", player: string, name: string) => {
    if (!filled(player)) return;
    const w = who.get(player), team = teamKey(p.posteam), key = `${p.game_id} ${team} ${player}`;
    const row = rows.get(key) ?? { game: p.game_id, week: csvNum(p.week), team, opp: teamKey(p.defteam), id: w?.id ?? player, name: w?.name ?? name, pos: w?.pos ?? "", pass: 0, rush: 0, tgt: 0, rec: 0 };
    row[k]++;
    rows.set(key, row);
  };
  return {
    play(p: Play) {
      if (p.season_type !== "REG") return;
      for (const t of [p.home_team, p.away_team]) played.set(teamKey(t), (played.get(teamKey(t)) ?? new Set()).add(csvNum(p.week)));
      if (!filled(p.yardline_100) || csvNum(p.yardline_100) > 20 || p.play_type === "no_play" || csvNum(p.two_point_attempt)) return;
      if (!csvNum(p.sack)) {
        if (csvNum(p.pass_attempt)) add(p, "pass", p.passer_player_id, p.passer_player_name);
        add(p, "tgt", p.receiver_player_id, p.receiver_player_name);
        if (csvNum(p.complete_pass)) add(p, "rec", p.receiver_player_id, p.receiver_player_name);
      }
      add(p, "rush", p.rusher_player_id, p.rusher_player_name);
    },
    done: (): Pick<RedZoneSeason, "rows" | "played"> => ({ rows: [...rows.values()], played: Object.fromEntries([...played].map(([t, w]) => [t, [...w].sort((a, b) => a - b)])) }),
  };
}

const COUNT: Record<RedZoneShow, (r: RedZoneRow) => number> = { all: (r) => r.pass + r.rush + r.tgt, rush: (r) => r.rush, targets: (r) => r.tgt };
/** What a share is out of. A pass is one play, though both the passer and the receiver get credit for it. */
const OUT_OF: Record<RedZoneShow, (r: RedZoneRow) => number> = { all: (r) => r.pass + r.rush, rush: (r) => r.rush, targets: (r) => r.tgt };
const GROUPS: GroupKey[] = ["QB", "RB", "WR", "TE", "OTHER"];

/** One team's page: everyone with a red zone play for that team. */
export function redZoneView(z: RedZoneSeason, s: SnapSeason, team: string): TeamRedZone {
  const last = Math.max(0, ...Object.values(z.played).flat());
  const has = Array.from({ length: last }, (_, i) => !!z.played[team]?.includes(i + 1));
  const mine = z.rows.filter((r) => r.team === team);
  const side = (show: RedZoneShow) => {
    const totals = has.map(() => 0);
    for (const r of mine) totals[r.week - 1] += OUT_OF[show](r);
    return shareSide(mine.map((r) => ({ ...r, n: COUNT[show](r) })).filter((r) => r.n > 0), totals, has, s, team, GROUPS, false);
  };
  return { team, season: z.season, weeks: shareWeeks(s, team, has), all: side("all"), rush: side("rush"), targets: side("targets") };
}

const HEAD = ["season", "week", "game_id", "player", "pfr_player_id", "espn_id", "position", "team", "opponent", "rz_pass_attempts", "rz_carries", "rz_targets", "rz_receptions", "rz_total", "rz_play_pct"];

/** Every team, one line per player per game with a red zone play. Shares are percents with one decimal. */
export function redZoneCsv(z: RedZoneSeason, s: SnapSeason): string {
  const plays = new Map<string, number>();
  for (const r of z.rows) plays.set(`${r.game} ${r.team}`, (plays.get(`${r.game} ${r.team}`) ?? 0) + OUT_OF.all(r));
  return [HEAD, ...z.rows.map((r) => {
    const p = s.players[r.id], of = plays.get(`${r.game} ${r.team}`)!;
    return [z.season, r.week, r.game, p?.name ?? r.name, p ? r.id : "", p?.espn ?? "", r.pos, r.team, r.opp, r.pass, r.rush, r.tgt, r.rec, COUNT.all(r), of ? Math.min(100, Math.round((COUNT.all(r) / of) * 1000) / 10) : 0];
  })].map((l) => l.map(csvCell).join(",")).join("\n") + "\n";
}

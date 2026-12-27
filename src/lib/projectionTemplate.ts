import Papa from "papaparse";
import { STATS } from "./markets";
import type { Slate, Sport } from "./types";

/** Stats few projection sites publish. An upload can still include them; the template leaves them out. */
const SKIP = ["q1pts", "q1reb", "q1ast", "fga", "fg3a", "ftm", "tkl_ast", "sacks"];

/** Football players with something to fill in. A player with no listed position stays in. */
const FOOTBALL = ["", "QB", "RB", "FB", "HB", "WR", "TE", "K", "PK"];

/** Books list these beside players in touchdown markets: "Dallas Cowboys D/ST", "No Touchdown", "No Scorer". */
const NOT_A_PLAYER = /\b(D\/ST|DST|Defense)$|^No (Touchdown|TD|Scorer|Touchdown Scorer)$/i;

export const templateStats = (sport: Sport) => STATS[sport].filter((s) => !SKIP.includes(s.key));

/** A projections file to fill in: today's players game by game, with a blank column for each stat. No averages in it, so anyone can have it. */
export function templateCsv(slate: Pick<Slate, "games" | "players" | "teams">, sport: Sport): string {
  const stats = templateStats(sport);
  const abbr = (id: string) => slate.teams[id]?.abbr ?? "";
  const rows = slate.games.flatMap((g) => [[g.awayId, g.homeId], [g.homeId, g.awayId]].flatMap(([team, opp]) =>
    Object.values(slate.players).filter((p) => p.teamId === team && !NOT_A_PLAYER.test(p.name.trim()) && (sport === "NBA" || FOOTBALL.includes(p.pos ?? "")))
      .sort((a, b) => a.pos.localeCompare(b.pos) || a.name.localeCompare(b.name))
      .map((p) => [p.name, abbr(team), abbr(opp), p.pos, ...stats.map(() => "")])));
  return Papa.unparse({ fields: ["Player", "Team", "Opponent", "Position", ...stats.map((s) => s.label)], data: rows });
}

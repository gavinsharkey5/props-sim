import type { Sport } from "./types";
import { easternDate, type ScoreboardGame } from "./data/espn";

const SITE: Record<Sport, string> = { NBA: "nba", NFL: "nfl", CFB: "college-football" };

/** Link to a game's ESPN page. `date` is the day (2026-12-27) or the start time; `team` is either team in it. */
export const espnGameHref = (sport: Sport, date: string, team: string) => `/api/espn-game?${new URLSearchParams({ sport, date, team })}`;

/** The US day a game was played on, from a day or a start time. Empty when it's neither. */
export const gameDay = (date: string) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : easternDate(date));

/** ESPN page for a team's game that day: the box score once it's over, Gamecast before and during. The day's scores when it isn't found. */
export function espnGameUrl(sport: Sport, day: string, team: string, games: ScoreboardGame[]): string {
  const g = games.find((x) => x.teams.some((t) => `${sport}-${t.abbr}` === team));
  const base = `https://www.espn.com/${SITE[sport]}`;
  return g ? `${base}/${g.state === "post" ? "boxscore" : "game"}/_/gameId/${g.espnId}` : `${base}/scoreboard/_/date/${day.replace(/-/g, "")}`;
}

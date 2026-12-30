import type { GameLog } from "./types";

/** The Minutes tab's key in the player page's address. It isn't a market: nothing to bet on, so no odds or edge. */
export const MINUTES = "minutes";

/** This season's games with minutes played, oldest first. Games he sat out don't count. */
export const minutesGames = (logs: GameLog[], season: number) => logs.filter((g) => g.season === season && !!g.minutes);

export const avgMinutes = (games: GameLog[]) => (games.length ? games.reduce((a, g) => a + (g.minutes ?? 0), 0) / games.length : null);

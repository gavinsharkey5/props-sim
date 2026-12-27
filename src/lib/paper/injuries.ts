import { fixAbbr } from "../data/espn";
import { athleteId, type EspnInjury } from "../data/news";
import type { Sport } from "../types";

/** Statuses that settle whether a player plays. Anything else (Questionable, Doubtful, Day-To-Day, or one we don't know) is undecided. */
const SETTLED = new Set(["Active", "Out", "Injured Reserve", "Suspension"]);

/**
 * How close to the start a clean injury list can be trusted. Earlier, nobody listed can just mean the report isn't out yet;
 * NFL inactives are due 90 minutes before kickoff. Same hour in which the schedule pulls closing odds.
 */
export const FINAL_WINDOW_MS = 60 * 60_000;

/** Team abbreviation -> players whose newest status is undecided. Null when the list is empty, which means the feed is broken. */
export function undecidedByTeam(sport: Sport, list: EspnInjury[]): Map<string, string[]> | null {
  if (!list.length) return null;
  const newest = new Map<string, EspnInjury>();
  for (const i of list) {
    const k = athleteId(i.athlete ?? {}) ?? i.athlete?.displayName ?? i.id;
    const have = newest.get(k);
    if (!have || (i.date ?? "") > (have.date ?? "")) newest.set(k, i);
  }
  const out = new Map<string, string[]>();
  for (const i of newest.values()) {
    if (SETTLED.has(i.status ?? "")) continue;
    const team = fixAbbr(sport, i.athlete?.team?.abbreviation ?? "");
    out.set(team, [...(out.get(team) ?? []), i.athlete?.displayName ?? ""]);
  }
  return out;
}

/** True once nobody on either team is undecided and the game starts within the hour. */
export function injuriesFinal(undecided: Map<string, string[]> | null, teams: string[], start: string, now: Date): boolean {
  if (!undecided) return false;
  const left = Date.parse(start) - now.getTime();
  return left > 0 && left <= FINAL_WINDOW_MS && !teams.some((t) => undecided.has(t));
}

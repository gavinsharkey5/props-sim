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

/** Projected for enough that the teammates' numbers assume he plays. */
export function isKeyPlayer(sport: Sport, v: Record<string, number>): boolean {
  const sum = (...keys: string[]) => keys.reduce((a, k) => a + (v[k] ?? 0), 0);
  return sport === "NBA" ? sum("pts", "reb", "ast") >= 10 : sum("rush_yds", "rec_yds") >= 15 || sum("pass_yds") >= 100;
}

/** Each player's most recent entry. */
function newestEntries(list: EspnInjury[]): EspnInjury[] {
  const newest = new Map<string, EspnInjury>();
  for (const i of list) {
    const k = athleteId(i.athlete ?? {}) ?? i.athlete?.displayName ?? i.id;
    const have = newest.get(k);
    if (!have || (i.date ?? "") > (have.date ?? "")) newest.set(k, i);
  }
  return [...newest.values()];
}

/**
 * Team abbreviation -> key players who are ruled out but still in the projections, so their teammates' numbers are
 * out of date (Chase Brown scratched, Samaje Perine still projected as the backup). New projections clear it.
 */
export function staleByTeam(sport: Sport, list: EspnInjury[], proj: Record<string, { values: Record<string, number> }>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const i of newestEntries(list)) {
    if (!SETTLED.has(i.status ?? "") || i.status === "Active") continue;
    const p = proj[`${sport}-${athleteId(i.athlete ?? {})}`];
    if (!p || !isKeyPlayer(sport, p.values)) continue;
    const team = fixAbbr(sport, i.athlete?.team?.abbreviation ?? "");
    out.set(team, [...(out.get(team) ?? []), i.athlete?.displayName ?? ""]);
  }
  return out;
}

/** Team abbreviation -> players whose newest status is undecided. Null when the list is empty, which means the feed is broken. */
export function undecidedByTeam(sport: Sport, list: EspnInjury[]): Map<string, string[]> | null {
  if (!list.length) return null;
  const out = new Map<string, string[]>();
  for (const i of newestEntries(list)) {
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

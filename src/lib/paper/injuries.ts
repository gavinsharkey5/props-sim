import { fixAbbr } from "../data/espn";
import { athleteId, type EspnInjury } from "../data/news";
import type { Sport } from "../types";
import { sameName, type Lineups } from "./lineups";

/** Statuses that settle whether a player plays. Anything else (Questionable, Doubtful, Day-To-Day, or one we don't know) is undecided. */
export const SETTLED = new Set(["Active", "Out", "Injured Reserve", "Suspension"]);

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
export function newestEntries(list: EspnInjury[]): EspnInjury[] {
  const newest = new Map<string, EspnInjury>();
  for (const i of list) {
    const k = athleteId(i.athlete ?? {}) ?? i.athlete?.displayName ?? i.id;
    const have = newest.get(k);
    if (!have || (i.date ?? "") > (have.date ?? "")) newest.set(k, i);
  }
  return [...newest.values()];
}

/** One line of a projection file. */
export interface FileRow { playerId: string | null; name: string; team: string; pos?: string; values: Record<string, number> }

const posOf = (r: FileRow) => (r.pos ?? "").toUpperCase().split(/[^A-Z]/)[0];
const workload = (r: FileRow) => (posOf(r) === "QB" ? r.values.pass_yds ?? 0 : (r.values.rush_yds ?? 0) + (r.values.rec_yds ?? 0));
const STARTERS: Record<string, number> = { QB: 1, RB: 1, TE: 1, WR: 3 };

/**
 * Teammates the file counts on who are out, and whose absence makes this player's own projection wrong.
 *  NFL: a starter at the same position who is projected for more than him. Chase Brown out changes Samaje Perine and
 *       Ja'Marr Chase out changes Tee Higgins, but a backup out doesn't change the starter, nor does another position.
 *       Who starts comes from the file itself: depth charts move the backup up once the starter is out.
 *  NBA: anyone with a real role, since his minutes go to the whole team.
 */
export function missingAhead(sport: Sport, rows: FileRow[], playerId: string, team: string, isOut: (id: string) => boolean): FileRow[] {
  const mates = rows.filter((r) => r.playerId && fixAbbr(sport, r.team) === team);
  const out = (r: FileRow) => r.playerId !== playerId && isKeyPlayer(sport, r.values) && isOut(r.playerId!);
  if (sport === "NBA") return mates.filter(out);
  const me = mates.find((r) => r.playerId === playerId);
  if (!me || !STARTERS[posOf(me)]) return [];
  return mates.filter((r) => posOf(r) === posOf(me)).sort((a, b) => workload(b) - workload(a))
    .slice(0, STARTERS[posOf(me)]).filter((r) => out(r) && workload(r) > workload(me));
}

/**
 * NBA starters the file has at bench numbers, so the whole team's minutes are off: Joel Embiid, 12/27, missing from the file;
 * DeAndre Jordan, 12/28, starting with 6.4 pts+reb+ast (10 minutes) until after tip. The files have no minutes column.
 */
const STARTER_PRA = 8;
export function surpriseStarters(rows: FileRow[], team: string, starters: string[]): string[] {
  return starters.filter((name) => {
    const r = rows.find((x) => fixAbbr("NBA", x.team) === team && sameName(x.name, name));
    return (r?.values.pts ?? 0) + (r?.values.reb ?? 0) + (r?.values.ast ?? 0) < STARTER_PRA;
  });
}

/** Player ids (NBA-123) whose newest status rules them out. */
export function ruledOut(sport: Sport, list: EspnInjury[]): Set<string> {
  return new Set(newestEntries(list).filter((i) => SETTLED.has(i.status ?? "") && i.status !== "Active").map((i) => `${sport}-${athleteId(i.athlete ?? {})}`));
}

/**
 * Team abbreviation -> players whose newest status is undecided. Null when the list is empty, which means the feed is broken.
 * A player in a confirmed starting five is playing, whatever the injury list still says.
 */
export function undecidedByTeam(sport: Sport, list: EspnInjury[], lineups?: Lineups): Map<string, string[]> | null {
  if (!list.length) return null;
  const out = new Map<string, string[]>();
  for (const i of newestEntries(list)) {
    if (SETTLED.has(i.status ?? "")) continue;
    const team = fixAbbr(sport, i.athlete?.team?.abbreviation ?? "");
    const five = lineups?.get(team);
    if (five?.confirmed && five.starters.some((n) => sameName(n, i.athlete?.displayName ?? ""))) continue;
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

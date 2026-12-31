import { fixAbbr } from "../data/espn";
import { athleteId, type EspnInjury } from "../data/news";
import type { GameLog } from "../types";
import { newestEntries, ruledOut, SETTLED } from "./injuries";
import { sameName, type FileRow, type Lineups } from "./lineups";

/** NBA players seen questionable lately: player id (NBA-123) -> when the site last saw it undecided. */
export type Seen = Record<string, { name: string; team: string; at: string }>;

const KEEP_MS = 18 * 3600_000; // one game day
const inFive = (lineups: Lineups, team: string, name: string) => { const l = lineups.get(team); return !!l?.confirmed && l.starters.some((n) => sameName(n, name)); };

/** Remember who is undecided right now. A confirmed starter is playing, whatever tag he still has. */
export function noteUndecided(seen: Seen, list: EspnInjury[], lineups: Lineups, now: Date): Seen {
  const out: Seen = Object.fromEntries(Object.entries(seen).filter(([, s]) => now.getTime() - Date.parse(s.at) < KEEP_MS));
  for (const i of newestEntries(list)) {
    const id = athleteId(i.athlete ?? {}), name = i.athlete?.displayName ?? "", team = fixAbbr("NBA", i.athlete?.team?.abbreviation ?? "");
    if (!id || SETTLED.has(i.status ?? "") || inFive(lineups, team, name)) continue;
    out[`NBA-${id}`] = { name, team, at: now.toISOString() };
  }
  return out;
}

const total = (v: Record<string, number>) => (v.pts ?? 0) + (v.reb ?? 0) + (v.ast ?? 0);
const ROLE = 10; // points + rebounds + assists: enough minutes to change his teammates'
const FULL = 0.85; // projected for this share of his usual: the file already has him playing

/** His last 10 games played, points + rebounds + assists. Null without any. */
export function usual(logs: GameLog[] | undefined): number | null {
  const g = (logs ?? []).filter((x) => x.minutes !== 0).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  return g.length ? g.reduce((a, x) => a + total(x.stats), 0) / g.length : null;
}

/**
 * An undecided NBA player who can't hold up his game: the file gives him nothing, and he usually does little when he plays
 * (Tyler Nickel, 12/30: no bets on the whole game). Both must be true. A star missing from the file still
 * counts, because his teammates have his minutes. So does anyone whose usual isn't known.
 */
export function isMinor(rows: FileRow[], id: string, name: string, team: string, avg: number | null): boolean {
  const mine = rows.filter((r) => r.playerId === id || (fixAbbr("NBA", r.team) === team && sameName(r.name, name)));
  return avg != null && avg < ROLE && mine.every((r) => total(r.values) === 0);
}

/**
 * Team -> players who were questionable when the file was uploaded and have since been ruled in. Their teammates are still
 * projected for his minutes, which shows edges that aren't real. A newer file clears it, and so does one that already had
 * him near his usual numbers. Players ruled out are missingAhead's job.
 */
export function ruledInSince(seen: Seen, list: EspnInjury[], lineups: Lineups, rows: FileRow[], uploadedAt: string, usualFor: (id: string) => number | null): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const gone = ruledOut("NBA", list);
  const newest = new Map(newestEntries(list).map((i) => [`NBA-${athleteId(i.athlete ?? {})}`, i]));
  for (const [id, s] of Object.entries(seen)) {
    const i = newest.get(id);
    if (gone.has(id) || (i && !SETTLED.has(i.status ?? "") && !inFive(lineups, s.team, s.name))) continue; // out, or still undecided
    const news = i?.status === "Active" && i.date ? i.date : s.at;
    if (Date.parse(news) <= Date.parse(uploadedAt)) continue;
    const avg = usualFor(id), row = rows.find((r) => r.playerId === id);
    if (avg != null && (avg < ROLE || total(row?.values ?? {}) >= FULL * avg)) continue;
    out.set(s.team, [...(out.get(s.team) ?? []), s.name]);
  }
  return out;
}

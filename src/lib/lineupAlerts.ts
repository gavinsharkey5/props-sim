/** @UnderdogNBA's "Lineup alert: Rockets will start A, B, C, D, E on Wednesday." turned into a confirmed five. */
import type { LineupGame, LineupPlayer, LineupTeam } from "./lineupBoard";
import { normName } from "./projections";

/** One announced starter: the name as posted, and the roster players it could be. */
export interface AnnouncedName { said: string; full: string[] }
/** `day` is the weekday in the post ("Wednesday"). */
export interface AnnouncedFive { team: string; day: string; names: AnnouncedName[] }
interface AlertPost { at: string; five?: AnnouncedFive }

/** The five names and the day, or null for any other post ("Bub Carrington starts second half..."). */
export function readFive(text: string): { names: string[]; day: string } | null {
  const m = text.match(/^lineup alert:\s*[\w .'-]+?\s+(?:will start|start|starting|lists? starters as)\s+(.+?)\s+(?:on|for)\s+(\w+day)\b/i);
  const names = m?.[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/).map((s) => s.trim()).filter(Boolean) ?? [];
  return m && names.length === 5 ? { names, day: m[2] } : null;
}

/** "Smith Jr." or "J. Smith" is Jabari Smith; "Smith" is not Smithson. */
export function saidIs(said: string, full: string): boolean {
  const s = normName(said), f = normName(full);
  if (!s) return false;
  if (f === s || f.endsWith(` ${s}`)) return true;
  const [first, ...last] = s.split(" ");
  return last.length > 0 && first.length <= 3 && f.startsWith(first) && f.endsWith(` ${last.join(" ")}`);
}

const weekday = (t: number) => new Date(t).toLocaleDateString("en-US", { weekday: "long", timeZone: "America/New_York" });

/** The team with Underdog's five as its starters, or null when a name can't be pinned to one player. */
function withFive(t: LineupTeam, five: AnnouncedFive, at: string): LineupTeam | null {
  const chosen: string[] = [];
  for (const n of five.names) {
    // the player already expected to start is the likeliest of two with the same last name
    const expected = t.starters.filter((p) => saidIs(n.said, p.name)).map((p) => p.name);
    const [name, twin] = expected.length ? expected : n.full;
    if (!name || twin || chosen.includes(name)) return null;
    chosen.push(name);
  }
  const same = (a: string, b: string) => normName(a) === normName(b);
  const incoming = chosen.filter((n) => !t.starters.some((p) => same(p.name, n)));
  const starters = t.starters.length === 5
    ? t.starters.map((p): LineupPlayer => (chosen.some((n) => same(n, p.name)) ? { name: p.name, pos: p.pos } : { name: incoming.shift()!, pos: p.pos }))
    : chosen.map((name): LineupPlayer => ({ name, pos: "" }));
  // someone who was expected to start but isn't stays listed if he's hurt
  const dropped = t.starters.filter((p) => p.status && !chosen.some((n) => same(n, p.name)));
  return { ...t, confirmed: true, confirmedBy: "Underdog", confirmedAt: at, starters, sidelined: [...dropped, ...t.sidelined.filter((p) => !chosen.some((n) => same(n, p.name)))] };
}

/** Confirms each team as soon as Underdog posts its five for today. A team RotoWire already confirmed is left alone. `posts` are newest first. */
export function confirmFromPosts(games: LineupGame[], posts: AlertPost[], now = Date.now()): LineupGame[] {
  const today = weekday(now);
  const team = (t: LineupTeam): LineupTeam => {
    const p = t.confirmed ? undefined : posts.find((x) => x.five?.team === t.abbr && x.five.day.toLowerCase() === today.toLowerCase());
    return (p && withFive(t, p.five!, p.at)) || t;
  };
  return games.map((g) => ({ ...g, away: team(g.away), home: team(g.home) }));
}

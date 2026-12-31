/**
 * @UnderdogNBA's and @UnderdogNFL's injury and lineup posts, from X's paid API. X charges for every post it returns, but only once per post per UTC day.
 * So we ask only for alerts (not video highlights), and in one-hour pieces: a finished hour is asked for once and kept.
 */
import "server-only";
import { unstable_cache } from "next/cache";
import { normName } from "../projections";
import { readFive, saidIs, type AnnouncedFive } from "../lineupAlerts";
import { readStatus, type PostStatus } from "../injuryPosts";
import { espnRoster, espnTeams, getJson, pool } from "./espn";

/** `teams`: abbreviations of the teams the post is about. `five`: the starters, when it announces them. `status`: the players it clearly rules out or in. */
export interface UnderdogPost { id: string; text: string; at: string; teams: string[]; five?: AnnouncedFive; status?: PostStatus[] }
type RawPost = Omit<UnderdogPost, "teams" | "five" | "status">;
/** `ids`: ESPN id by player name. */
export interface RosterTeam { abbr: string; name: string; players: string[]; ids?: Record<string, string>; pos?: Record<string, string> }

const HOUR = 3600_000;
/** NFL posts are mostly practice reports ("DeVonta Smith (calf) doesn't practice Wednesday"), and stay useful for a day. `keep`: hours a finished piece is saved, longer than `back` so it isn't paid for twice. */
const FEED: Record<"NBA" | "NFL", { query: string; back: number; keep: number; version: string }> = {
  NBA: { back: 6, keep: 12, version: "underdog-nba-v2", query: 'from:UnderdogNBA (alert OR questionable OR doubtful OR probable OR injury OR "ruled out" OR "will not return" OR available OR listed OR "will play" OR "will not play" OR "minutes restriction") -is:retweet -is:reply' },
  NFL: { back: 24, keep: 36, version: "underdog-nfl-v1", query: 'from:UnderdogNFL (alert OR practice OR practices OR questionable OR doubtful OR injury OR inactive OR active OR IR OR "ruled out" OR "will not return" OR "will play" OR "will not play" OR "won\'t play" OR "expected to play") -is:retweet -is:reply' },
};
export type PostSport = keyof typeof FEED;

/** The clock hours to ask for, oldest first. An hour is closed a minute after it ends, so late posts aren't missed. */
export function hourPieces(now: number, back = FEED.NBA.back): { start: number; closed: boolean }[] {
  const first = Math.floor(now / HOUR) * HOUR - back * HOUR;
  return Array.from({ length: back + 1 }, (_, i) => ({ start: first + i * HOUR, closed: now >= first + (i + 1) * HOUR + 60_000 }));
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
const clean = (s: string) => s.replace(/https:\/\/t\.co\/\w+/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

async function askX(sport: PostSport, start: number, closed: boolean): Promise<RawPost[]> {
  const q = new URLSearchParams({ query: FEED[sport].query, max_results: "100", "tweet.fields": "created_at", start_time: stamp(start), ...(closed && { end_time: stamp(start + HOUR) }) });
  const r = await fetch(`https://api.x.com/2/tweets/search/recent?${q}`, { headers: { Authorization: `Bearer ${process.env.X_BEARER_TOKEN?.trim()}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`X ${r.status} ${(await r.text()).slice(0, 200)}`); // thrown, so a failure is never saved
  const d = (await r.json()) as { data?: { id: string; text: string; created_at: string }[] };
  return (d.data ?? []).map((p) => ({ id: p.id, text: clean(p.text), at: p.created_at }));
}

const piece = (sport: PostSport, start: number, closed: boolean) =>
  unstable_cache(() => askX(sport, start, closed), [FEED[sport].version, String(start), closed ? "closed" : "open"], { revalidate: closed ? FEED[sport].keep * 3600 : 60 })();

const has = (text: string, name: string) => !!name && text.includes(name) && new RegExp(`(^| )${name}s?( |$)`).test(text);

/** The five a post announces, with who each name could be on that team's roster. */
export function fiveIn(text: string, teams: RosterTeam[]): AnnouncedFive | undefined {
  const read = readFive(text);
  if (!read) return undefined;
  const lead = teamsIn(text.split(/\b(?:will start|start|starting|lists? starters)\b/i)[0], teams.map((t) => ({ ...t, players: [] })));
  const team = lead.length === 1 ? teams.find((t) => t.abbr === lead[0]) : undefined;
  return team && { team: team.abbr, day: read.day, names: read.names.map((said) => ({ said, full: team.players.filter((p) => saidIs(said, p)) })) };
}

/**
 * The players a post rules out or in. A name has to be exactly one player: on two teams, the one who plays a position with
 * props (DeVonta Smith the Eagles WR, not the Panthers CB), and nobody if that doesn't settle it.
 */
export function statusIn(text: string, at: string, teams: RosterTeam[]): PostStatus[] {
  const read = readStatus(text, at);
  return (read?.names ?? []).flatMap((said) => {
    let hits = teams.flatMap((t) => t.players.filter((p) => normName(p) === normName(said)).map((name) => ({ name, team: t.abbr, id: t.ids?.[name] ?? "", pos: t.pos?.[name] ?? "" })));
    if (hits.length > 1) hits = hits.filter((h) => PROP_POS.test(h.pos));
    const [h] = hits;
    return hits.length === 1 && h.id ? [{ id: h.id, name: h.name, team: h.team, out: read!.out, ...(read!.week && { week: read!.week }) }] : [];
  });
}

const PROP_POS = /^(QB|RB|FB|WR|TE|K)$/;
/**
 * "Status alert: Steven Adams active..." -> HOU, from the rosters. "Lineup alert: Rockets will start..." -> HOU, from the name.
 * When players on two teams share the name, it's the one whose team the post names, then the one whose "Jr." or "II" it writes,
 * then the one who plays a position with props (DeVonta Smith the Eagles WR, not the Panthers CB). Still tied: every team.
 */
export function teamsIn(text: string, teams: RosterTeam[]): string[] {
  const t = normName(text.replace(/\s+/g, " "));
  const named = new Set(teams.filter((x) => has(t, normName(x.name).split(" ").at(-1) ?? "") || (x.abbr === "PHI" && has(t, "sixers"))).map((x) => x.abbr));
  const people = new Map<string, { abbr: string; name: string; pos?: string }[]>();
  for (const x of teams) for (const name of x.players) {
    const k = normName(name);
    if (has(t, k)) people.set(k, [...(people.get(k) ?? []), { abbr: x.abbr, name, pos: x.pos?.[name] }]);
  }
  const about = new Set(named);
  for (let who of people.values()) {
    const narrow = (ok: (p: (typeof who)[number]) => boolean) => { const left = who.filter(ok); if (left.length) who = left; };
    narrow((p) => named.has(p.abbr));
    narrow((p) => /\b(jr|sr|ii|iii|iv|v)\b\.?$/i.test(p.name) && has(text.toLowerCase().replace(/[^a-z ]/g, ""), p.name.toLowerCase().replace(/[^a-z ]/g, "")));
    narrow((p) => PROP_POS.test(p.pos ?? ""));
    for (const p of who) about.add(p.abbr);
  }
  return teams.filter((x) => about.has(x.abbr)).map((x) => x.abbr);
}

async function rosters(sport: PostSport): Promise<RosterTeam[]> {
  const teams = await espnTeams(sport);
  return pool(teams, 8, async (t) => {
    const list = await espnRoster(sport, t.id);
    return { abbr: t.abbr, name: t.name, players: list.map((a) => a.name), ids: Object.fromEntries(list.map((a) => [a.name, a.id])), pos: Object.fromEntries(list.map((a) => [a.name, a.pos])) };
  });
}

/**
 * Whether a game starts within 75 minutes, and its NFL week (regular season). Paper Trades only bets in the last hour, so
 * there's no reason to pay X earlier.
 */
export async function gameSoon(sport: PostSport, now: number): Promise<{ week?: number } | null> {
  const date = new Date(now).toLocaleDateString("en-CA", { timeZone: "America/New_York" }).replace(/-/g, "");
  type Ev = { date: string; week?: { number?: number }; season?: { type?: number } };
  const d = await getJson<{ events?: Ev[] }>(`https://site.api.espn.com/apis/site/v2/sports/${sport === "NFL" ? "football/nfl" : "basketball/nba"}/scoreboard?dates=${date}`, 600);
  const e = d?.events?.find((x) => { const t = Date.parse(x.date) - now; return t > 0 && t <= 75 * 60_000; });
  return e ? { week: sport === "NFL" && e.season?.type === 2 ? e.week?.number : undefined } : null;
}

/**
 * The last few hours of posts, newest first. Null when there is no key, or X won't answer at all.
 * `fresh` asks X for the current hour now. The saved copy can be as old as the last visit, too old to bet on; posts already paid for today are free.
 */
export async function underdogPosts(sport: PostSport = "NBA", now = Date.now(), fresh = false, back = FEED[sport].back): Promise<UnderdogPost[] | null> {
  if (!process.env.X_BEARER_TOKEN) return null;
  const got = await Promise.all(hourPieces(now, back).map((p) => (fresh && !p.closed ? askX(sport, p.start, false) : piece(sport, p.start, p.closed)).catch((e) => { console.warn("Underdog posts", e); return null; })));
  if (got.every((g) => !g)) return null;
  const posts = [...new Map(got.flatMap((g) => g ?? []).map((p) => [p.id, p])).values()].sort((a, b) => b.at.localeCompare(a.at));
  if (!posts.length) return [];
  const teams = await rosters(sport).catch(() => []);
  return posts.map((p) => {
    const five = fiveIn(p.text, teams);
    const status = statusIn(p.text, p.at, teams);
    return { ...p, teams: teamsIn(p.text, teams), ...(five && { five }), ...(status.length && { status }) };
  });
}

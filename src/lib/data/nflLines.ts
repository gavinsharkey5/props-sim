/**
 * Past NFL betting lines: what each book offered five minutes before kickoff, from The Odds API's
 * historical endpoint. One saved file per game. Costs 10 credits per market returned, so a finished
 * game is only ever fetched once.
 */
import { readJson, writeJson } from "../archive/server";
import { matchPlayer, normName } from "../projections";
import type { Player } from "../types";
import { easternDate, parseNflBox, type NflSummary } from "./nflDefense";

/** Odds API market -> our market key. */
export const LINE_MARKETS: Record<string, string> = {
  player_rush_yds: "rush_yds", player_rush_attempts: "rush_att", player_rush_longest: "rush_long",
  player_reception_yds: "rec_yds", player_receptions: "rec", player_reception_longest: "rec_long",
  player_pass_yds: "pass_yds", player_pass_tds: "pass_td", player_pass_completions: "pass_cmp",
  player_pass_interceptions: "pass_int", player_pass_longest_completion: "pass_long",
  player_anytime_td: "anytime_td", player_rush_reception_yds: "rush_rec_yds",
};
/** Eight books: billed as one region. */
const LINE_BOOKS: Record<string, string> = {
  draftkings: "draftkings", fanduel: "fanduel", betmgm: "betmgm", williamhill_us: "caesars",
  betrivers: "betrivers", fanatics: "fanatics", espnbet: "thescore", hardrockbet: "hardrock",
};
export const MAX_GAME_COST = Object.keys(LINE_MARKETS).length * 10;

/** [book, line, over price, under price] */
export type SavedLine = [string, number, number | null, number | null];
export interface GameLines {
  id: string; // ESPN event id
  date: string; // US Eastern
  snapshot: string; // when the prices were recorded
  cost: number; // credits spent on this game
  /** players[athleteId][market] */
  players: Record<string, Record<string, SavedLine[]>>;
  /** names with a line but no match in the box score (did not play, or no touches) */
  misses: string[];
  /** matched on a close spelling, not an exact name: "book name -> box score name" */
  fuzzy: string[];
}

export const linesPath = (season: number, eventId: string) => `dvp-lines/NFL/${season}/${eventId}.json`;
/** NFL seasons are named for the year they start in. */
export const nflSeason = (easternDay: string) => { const [y, m] = easternDay.split("-").map(Number); return m >= 3 ? y : y - 1; };

export interface HistOdds {
  timestamp: string;
  data: { id: string; commence_time: string; bookmakers: { key: string; markets: { key: string; outcomes: { name: string; description?: string; price: number; point?: number }[] }[] }[] };
}

/** Prices -> saved lines, matched only to players in that game's box score. */
export function parseLines(d: HistOdds, box: { id: string; name: string }[]): Pick<GameLines, "players" | "misses" | "fuzzy"> {
  const pool = box.map((p): Player => ({ id: p.id, sport: "NFL", name: p.name, teamId: "", pos: "" }));
  const found = new Map<string, string | null>();
  const fuzzy: string[] = [];
  const find = (name: string) => {
    if (found.has(name)) return found.get(name)!;
    const same = pool.filter((p) => normName(p.name) === normName(name));
    let id = same.length === 1 ? same[0].id : null;
    if (!same.length) {
      id = matchPlayer(name, undefined, pool, {}, {}).playerId;
      if (id) fuzzy.push(`${name} -> ${pool.find((p) => p.id === id)!.name}`);
    }
    found.set(name, id);
    return id;
  };
  const players: GameLines["players"] = {};
  for (const bm of d.data.bookmakers) {
    const book = LINE_BOOKS[bm.key];
    if (!book) continue;
    for (const m of bm.markets) {
      const market = LINE_MARKETS[m.key];
      if (!market) continue;
      for (const o of m.outcomes) {
        const line = market === "anytime_td" ? 0.5 : o.point;
        const id = o.description ? find(o.description) : null;
        if (!id || line == null) continue;
        const list = ((players[id] ??= {})[market] ??= []);
        let row = list.find((r) => r[0] === book && r[1] === line);
        if (!row) list.push((row = [book, line, null, null]));
        row[o.name === "Over" || o.name === "Yes" ? 2 : 3] = o.price;
      }
    }
  }
  return { players, fuzzy, misses: [...found].filter(([, id]) => !id).map(([n]) => n) };
}

/** One Odds API call. `cost` is what the API says it charged. */
async function historical<T>(path: string): Promise<{ body: T; cost: number; used: number }> {
  const r = await fetch(`https://api.the-odds-api.com/v4/historical/sports/americanfootball_nfl/${path}`, { headers: { "x-api-key": process.env.ODDS_API_KEY ?? "" }, cache: "no-store" });
  if (!r.ok) throw new Error(`Odds API ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return { body: (await r.json()) as T, cost: Number(r.headers.get("x-requests-last") ?? 0), used: Number(r.headers.get("x-requests-used") ?? 0) };
}

type HistEvents = { data: { id: string; commence_time: string; home_team: string; away_team: string }[] };
const eventLists = new Map<string, Promise<{ body: HistEvents; cost: number }>>(); // games that kick off together share one lookup

/** Fetches and saves one finished game's lines. `espnId` is ESPN's event id. */
export async function saveGameLines(espnId: string): Promise<GameLines & { used: number }> {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${espnId}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  const sum = (await r.json()) as NflSummary & { header: { competitions: { date: string; competitors: { team: { displayName: string } }[] }[] } };
  const box = parseNflBox(espnId, sum);
  if (!box) throw new Error("no box score");
  const comp = sum.header.competitions[0];
  const at = new Date(new Date(comp.date).getTime() - 5 * 60000).toISOString().replace(/\.\d+Z$/, "Z");

  const first = !eventLists.has(at);
  if (first) eventLists.set(at, historical<HistEvents>(`events?date=${at}`));
  const events = await eventLists.get(at)!;
  const names = comp.competitors.map((c) => c.team.displayName).sort().join("|");
  const hits = events.body.data.filter((e) => [e.home_team, e.away_team].sort().join("|") === names && easternDate(e.commence_time) === box.date);
  if (hits.length !== 1) throw new Error(`${hits.length} Odds API events for ${names} on ${box.date}`);

  const odds = await historical<HistOdds>(`events/${hits[0].id}/odds?date=${at}&bookmakers=${Object.keys(LINE_BOOKS).join(",")}&markets=${Object.keys(LINE_MARKETS).join(",")}&oddsFormat=american`);
  const lines: GameLines = {
    id: espnId, date: box.date, snapshot: odds.body.timestamp, cost: odds.cost + (first ? events.cost : 0),
    ...parseLines(odds.body, box.t.flatMap((t) => t.p.map(([id, name]) => ({ id, name })))),
  };
  await writeJson(linesPath(nflSeason(box.date), espnId), lines);
  return { ...lines, used: odds.used };
}

export const readGameLines = (season: number, espnId: string) => readJson<GameLines>(linesPath(season, espnId));

/**
 * Money available on Polymarket US. The odds feed sends its prop prices without amounts, so they come from Polymarket's own public
 * order book when a prop is opened (see polyMoney.ts). They are only shown: no best price, edge or pick uses them. No fetching here, so it can be tested.
 */
import { americanToProb } from "./odds";
import { TAKER_FEE } from "./predictionFees";
import { normName } from "./projections";
import type { Prop, Sport } from "./types";

export const POLY = "polymarket";

/** What's for sale on each side, cheapest first: [price for one $1 contract before fees, dollars it takes to buy them all]. */
export type Level = [price: number, usd: number];
export interface Depth { over: Level[]; under: Level[] }

export interface PolyMarket {
  slug: string; sportsMarketType?: string; line?: number | null; closed?: boolean;
  metadata?: { playerName?: string } | null;
  marketSides?: { team?: { name?: string } | null }[];
}
export interface PolyEvent { slug: string; startTime: string; markets?: PolyMarket[] }
type Px = { px: { value: string }; qty: string };
export interface PolyBook { bids?: Px[]; offers?: Px[] }

/** Polymarket's player markets that are the same bet as one of ours. */
const TYPES: Record<string, string> = {
  basketball_player_points: "pts", basketball_player_rebounds: "reb", basketball_player_assists: "ast", basketball_player_threes: "fg3m",
  basketball_player_points_rebounds_assists: "pra", basketball_player_steals: "stl", basketball_player_blocks: "blk",
  basketball_player_double_double: "dd", basketball_player_triple_double: "td",
  football_player_passing_yards: "pass_yds", football_player_passing_touchdowns: "pass_td", football_player_passing_attempts: "pass_att",
  football_player_passing_completions: "pass_cmp", football_player_interceptions_thrown: "pass_int", football_player_rushing_yards: "rush_yds",
  football_player_rushing_attempts: "rush_att", football_player_receiving_yards: "rec_yds", football_player_receptions: "rec",
  football_player_longest_reception: "rec_long", football_player_scrimmage_yards: "rush_rec_yds",
  football_player_touchdowns: "anytime_td", football_player_first_touchdown: "first_td",
};
const YES_NO = new Set(["dd", "td", "first_td"]);

/** Our line for a player market: "15 or more" is over 14.5. */
function propLine(market: string, line: number | null | undefined): number | null {
  if (YES_NO.has(market)) return 0.5;
  return line == null ? null : Number.isInteger(line) ? line - 0.5 : line;
}

/** The event for a game: the same two teams, starting within half a day. */
export function findEvent(events: PolyEvent[], home: string, away: string, start: string): PolyEvent | undefined {
  const nick = (s?: string) => s?.toLowerCase().split(" ").pop(); // "LA Clippers" and "Los Angeles Clippers"
  const want = [nick(home), nick(away)].sort().join();
  return events.find((e) => {
    const names = (e.markets?.[0]?.marketSides ?? []).map((s) => nick(s.team?.name));
    return names.length === 2 && names.sort().join() === want && Math.abs(Date.parse(e.startTime) - Date.parse(start)) < 12 * 3_600_000;
  });
}

export const betKey = (playerId: string, market: string, line: number) => `${playerId}:${market}:${line}`;

/** The Polymarket market behind each Polymarket price on our props, by betKey. A bet that fits none, or more than one, is left out. */
export function matchMarkets(markets: PolyMarket[], props: Prop[], nameOf: (playerId: string) => string | undefined): Record<string, string> {
  const byBet = new Map<string, string | null>();
  for (const m of markets) {
    const market = TYPES[m.sportsMarketType ?? ""], name = m.metadata?.playerName;
    const line = market && name && !m.closed ? propLine(market, m.line) : null;
    if (line == null) continue;
    const k = `${normName(name!)}|${market}|${line}`;
    byBet.set(k, byBet.has(k) ? null : m.slug);
  }
  const out: Record<string, string> = {};
  for (const p of props) for (const b of p.books) {
    const name = b.book === POLY ? nameOf(p.playerId) : undefined;
    const slug = name && byBet.get(`${normName(name)}|${p.market}|${b.line}`);
    if (slug) out[betKey(p.playerId, p.market, b.line)] = slug;
  }
  return out;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** Buying "no" at 60 cents is taking someone's 40 cent bid for "yes". */
export function depthOf(b: PolyBook): Depth {
  const side = (rows: Px[] | undefined, no: boolean): Level[] =>
    (rows ?? []).map((r): Level => { const p = no ? 1 - Number(r.px.value) : Number(r.px.value); return [round(p), round(p * Number(r.qty))]; })
      .filter(([p, usd]) => p > 0 && p < 1 && usd > 0).sort((x, y) => x[0] - y[0]);
  return { over: side(b.offers, false), under: side(b.bids, true) };
}

/** Shown odds are rounded to a whole number and include the fee. Less than half of the 1 cent step between prices. */
const SLACK = 0.004;

/** Dollars that can be bet at the odds shown or better. Undefined when that price is gone. */
export function moneyAt(levels: Level[], shown: number): number | undefined {
  const max = americanToProb(shown) + SLACK;
  const usd = levels.reduce((sum, [p, u]) => (Math.min(0.995, p + TAKER_FEE.polymarket * p * (1 - p)) <= max ? sum + u : sum), 0);
  return usd > 0 ? usd : undefined;
}

export const hasDepth = (sport: Sport) => sport === "NFL" || sport === "NBA"; // no college football props there

/** When the next request can go: Polymarket allows about 6 in 10 seconds (measured 2026-12-31), so no more than 5. `sent` holds past send times. */
export function nextSlot(sent: number[], now: number): number {
  const recent = sent.filter((t) => now - t < WINDOW);
  return recent.length < PER_WINDOW ? now : recent[recent.length - PER_WINDOW] + WINDOW;
}
const WINDOW = 10_500, PER_WINDOW = 5;

/**
 * Money available on Polymarket US. The odds feed sends its prices without amounts, so they come from Polymarket's own public
 * order book (see data/polymarketBook.ts) and are added to prices already on the page. They are for show only: tooThin ignores them,
 * so they never change a best price, an edge or a pick. No fetching here, so it can be tested.
 */
import { americanToProb } from "./odds";
import { TAKER_FEE } from "./predictionFees";
import { normName } from "./projections";
import type { BookGameLine, LinePair, Prop, Sport } from "./types";

export const POLY = "polymarket";

/** What's for sale on each side, cheapest first: [price for one $1 contract before fees, dollars it takes to buy them all]. */
export type Level = [price: number, usd: number];
export interface Depth { over: Level[]; under: Level[] }
/** One game's order books, by prop id (`player:market:line`), or gameKey for its moneyline, spread and total. */
export type GameDepth = Record<string, Depth>;

export interface PolyMarket {
  slug: string; sportsMarketType?: string; line?: number | null; closed?: boolean;
  metadata?: { playerName?: string } | null;
  marketSides?: { long?: boolean; team?: { name?: string } | null }[];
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

export const gameKey = (kind: "ml" | "spread" | "total", point = 0) => `${kind}:${point}`;

/** The event for a game: the same two teams, starting within half a day. */
export function findEvent(events: PolyEvent[], home: string, away: string, start: string): PolyEvent | undefined {
  const nick = (s?: string) => s?.toLowerCase().split(" ").pop(); // "LA Clippers" and "Los Angeles Clippers"
  const want = [nick(home), nick(away)].sort().join();
  return events.find((e) => {
    const names = (e.markets?.[0]?.marketSides ?? []).map((s) => nick(s.team?.name));
    return names.length === 2 && names.sort().join() === want && Math.abs(Date.parse(e.startTime) - Date.parse(start)) < 12 * 3_600_000;
  });
}

/** Which Polymarket market holds each Polymarket price we show for a game. `flip`: its "yes" is our under, or the home team. */
export function matchMarkets(markets: PolyMarket[], props: Prop[], nameOf: (playerId: string) => string | undefined, lines: BookGameLine | undefined, home: string): { key: string; slug: string; flip: boolean }[] {
  const byBet = new Map<string, string | null>();
  const put = (k: string, slug: string) => byBet.set(k, byBet.has(k) ? null : slug); // two markets for one bet: can't tell which is ours
  const out: { key: string; slug: string; flip: boolean }[] = [];
  const nick = (s?: string) => s?.toLowerCase().split(" ").pop();
  for (const m of markets) {
    if (m.closed) continue;
    const market = TYPES[m.sportsMarketType ?? ""], name = m.metadata?.playerName;
    if (market && name) {
      const line = propLine(market, m.line);
      if (line != null) put(`${normName(name)}|${market}|${line}`, m.slug);
      continue;
    }
    const homeLong = nick(m.marketSides?.find((s) => s.long)?.team?.name) === nick(home);
    if (/_team_full_game_winner$/.test(m.sportsMarketType ?? "")) { if (lines?.ml) out.push({ key: gameKey("ml"), slug: m.slug, flip: homeLong }); }
    else if (m.line == null) continue;
    else if (/_team_full_game_spread$/.test(m.sportsMarketType ?? "")) { const point = homeLong ? m.line : 0 - m.line; if (lines?.spread?.point === point) out.push({ key: gameKey("spread", point), slug: m.slug, flip: homeLong }); }
    else if (/_team_full_game_total$/.test(m.sportsMarketType ?? "") && lines?.total?.point === m.line) out.push({ key: gameKey("total", m.line), slug: m.slug, flip: false });
  }
  const seen = new Set<string>();
  for (const p of props) for (const b of p.books) {
    const key = `${p.playerId}:${p.market}:${b.line}`, name = nameOf(p.playerId);
    if (b.book !== POLY || !name || seen.has(key)) continue;
    seen.add(key);
    const slug = byBet.get(`${normName(name)}|${p.market}|${b.line}`);
    if (slug) out.push({ key, slug, flip: false });
  }
  return out;
}

const KEEP = 6; // price levels: enough to cover a price that moved a few cents
const cents = (n: number) => Math.round(n * 10_000) / 10_000;

/** Buying "no" at 60 cents is taking someone's 40 cent bid for "yes". */
export function depthOf(b: PolyBook, flip: boolean): Depth {
  const side = (rows: Px[] | undefined, no: boolean): Level[] =>
    (rows ?? []).map((r): Level => { const p = no ? 1 - Number(r.px.value) : Number(r.px.value); return [cents(p), cents(p * Number(r.qty))]; })
      .filter(([p, usd]) => p > 0 && p < 1 && usd > 0).sort((x, y) => x[0] - y[0]).slice(0, KEEP);
  const yes = side(b.offers, false), no = side(b.bids, true);
  return flip ? { over: no, under: yes } : { over: yes, under: no };
}

/** Shown odds are rounded to a whole number and include the fee. Less than half of the 1 cent step between prices. */
const SLACK = 0.004;
/** Moneylines move in tenths of a cent, so only the rounding is allowed for. */
const ML_SLACK = 0.0015;

/** Dollars that can be bet at the odds shown or better. Undefined when that price is gone. */
export function moneyAt(levels: Level[] | undefined, shown: number | null | undefined, slack = SLACK): number | undefined {
  if (!levels || shown == null) return undefined;
  const max = americanToProb(shown) + slack;
  const usd = levels.reduce((sum, [p, u]) => (Math.min(0.995, p + TAKER_FEE.polymarket * p * (1 - p)) <= max ? sum + u : sum), 0);
  return usd > 0 ? usd : undefined;
}

/** The same props with Polymarket's amounts filled in. Props without one are returned as they are. */
export function withDepth(props: Prop[], games: Record<string, GameDepth>): Prop[] {
  return props.map((p) => {
    const d = games[p.gameId];
    if (!d || !p.books.some((b) => b.book === POLY)) return p;
    return { ...p, books: p.books.map((b) => {
      const x = b.book === POLY ? d[`${p.playerId}:${p.market}:${b.line}`] : undefined;
      return x ? { ...b, overMoney: moneyAt(x.over, b.over), underMoney: moneyAt(x.under, b.under) } : b;
    }) };
  });
}

/** Game lines. The feed does send amounts for moneylines, so those stay when the order book has none at that price. */
export function linesWithDepth(lines: Record<string, BookGameLine[]>, games: Record<string, GameDepth>): Record<string, BookGameLine[]> {
  const fill = <T extends LinePair>(pair: T | undefined, x: Depth | undefined, slack?: number): T | undefined => (pair && x ? { ...pair, aMoney: moneyAt(x.over, pair.a, slack) ?? pair.aMoney, bMoney: moneyAt(x.under, pair.b, slack) ?? pair.bMoney } : pair);
  return Object.fromEntries(Object.entries(lines).map(([id, rows]) => {
    const d = games[id];
    return [id, !d ? rows : rows.map((r) => (r.book !== POLY ? r : {
      ...r, ml: fill(r.ml, d[gameKey("ml")], ML_SLACK), spread: fill(r.spread, r.spread && d[gameKey("spread", r.spread.point)]), total: fill(r.total, r.total && d[gameKey("total", r.total.point)]),
    }))];
  }));
}

export const hasDepth = (sport: Sport) => sport === "NFL" || sport === "NBA"; // no college football props there

const MIN = 60_000;
/** How long a game's amounts last: 2 minutes in the last 4 hours, like its prices, and half an hour before that. */
export const depthFor = (start: string, now: number) => (Date.parse(start) - now <= 240 * MIN ? 2 : 30) * MIN;

import { MARKET_BY_KEY, marketStats } from "../markets";
import type { Slate, Sport } from "../types";
import { STAKE, type PaperBet } from "./types";

/** Ladder rungs you add to Paper Trades yourself, from the Ladders page. One bet per rung. */
export interface LadderRung { line: number; book: string; odds: number; prob: number; edge: number }
export interface LadderInput { sport: Sport; playerId: string; gameId: string; market: string; main?: number; mean?: number; rungs: LadderRung[] }

const etDay = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
export const ladderId = (start: string, playerId: string, market: string, line: number) => `${etDay(start)}|ladder|${playerId}|${market}|over|${line}`;

/** Stats the box scores carry, so a bet on them can be graded. The rest (first quarter, kicking, longest completion) can't be. */
const GRADED: Partial<Record<Sport, string[]>> = {
  NBA: ["pts", "reb", "ast", "stl", "blk", "tov", "fg3m", "fg3a", "fga", "ftm"],
  NFL: ["pass_cmp", "pass_att", "pass_yds", "pass_td", "rush_att", "rush_yds", "rush_td", "rush_long", "rec", "rec_yds", "rec_td", "rec_long"],
};
export function canPaper(sport: Sport, market: string): boolean {
  const m = MARKET_BY_KEY[market], ok = GRADED[sport];
  return !!m && !m.binary && !!ok && m.sport.includes(sport) && marketStats(m).every((s) => ok.includes(s));
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const goodRung = (r: LadderRung | null) => !!r && num(r.line) && num(r.odds) && Math.abs(r.odds) >= 100 && num(r.prob) && r.prob > 0 && r.prob < 1 && num(r.edge) && typeof r.book === "string" && /^[a-z0-9_]{1,30}$/.test(r.book);

/** Turn the picked rungs into bets, with the player and game taken from the site's own slate. A string is why it can't. */
export function ladderBets(input: LadderInput, slate: Pick<Slate, "games" | "players" | "teams">, now = new Date()): PaperBet[] | string {
  const { sport, playerId, market, rungs } = input;
  if (!canPaper(sport, market)) return "This bet can't be graded, so it can't be paper traded.";
  if (!Array.isArray(rungs) || !rungs.length || rungs.length > 40 || !rungs.every(goodRung)) return "Pick at least one rung.";
  const player = slate.players[playerId], game = slate.games.find((g) => g.id === input.gameId);
  if (!player || !game || (player.teamId !== game.homeId && player.teamId !== game.awayId)) return "This game isn't on the slate anymore.";
  if (new Date(game.start) <= now || game.status !== "pregame") return "This game has already started.";
  const at = now.toISOString();
  return rungs.map((r) => ({
    id: ladderId(game.start, playerId, market, r.line), kind: "ladder" as const, sport, date: etDay(game.start), loggedAt: at,
    market, label: MARKET_BY_KEY[market].label, side: "over" as const, line: r.line, main: num(input.main) ? input.main : undefined,
    playerId, player: player.name, team: slate.teams[player.teamId].abbr, opp: slate.teams[player.teamId === game.homeId ? game.awayId : game.homeId].abbr, start: game.start,
    book: r.book, odds: r.odds, prob: r.prob, edge: r.edge, stake: STAKE[sport], proj: { mean: num(input.mean) ? input.mean : undefined },
    close: { book: r.book, odds: r.odds, at }, status: "open" as const,
  }));
}

/** Add new bets, keeping the first price of a rung that is already there. */
export function mergeLadders(had: PaperBet[], add: PaperBet[]): PaperBet[] {
  const ids = new Set(had.map((b) => b.id));
  return [...had, ...add.filter((b) => !ids.has(b.id) && ids.add(b.id))];
}

/** A rung can be taken back until its game starts; after that the result stands. */
export const canRemove = (b: PaperBet, now = new Date()) => b.status === "open" && new Date(b.start) > now;

import { groupOf } from "../markets";
import { atdStake, isAtdYes } from "../atd";
import { americanToDecimal } from "../odds";
import type { Sport } from "../types";

/**
 * A paper (logged, not placed) bet. Five kinds:
 * - "doubles": NBA double-double / triple-double priced by our simulation
 * - "alt": an alt-ladder line at 25%+ edge (20%+ on NBA defense markets, here and below), as shown in the Plays tab's Alt lines section
 * - "main": a main line at 25%+ edge, picked like the Plays tab's main section, or an Anytime TD "Yes" at 0.1%+
 * - "star": a rung of a star player's ladder (overs above the main line, 25%+ edge); several per player and market
 * - "ladder": a rung you added yourself from the Ladders page (see ladders.ts); kept apart from the bets the site picks
 * Bets logged before alts existed have no kind / sport: they are NBA doubles.
 */
export interface PaperBet {
  id: string;
  kind?: "doubles" | "alt" | "main" | "star" | "ladder";
  sport?: Sport;
  date: string; // game day, ET (YYYY-MM-DD)
  loggedAt: string;
  market: string; // our market key: dd / td, or pts, pra, rec_yds...
  label?: string; // market name, e.g. "Pts+Ast"
  side: "over" | "under"; // over = Yes for DD/TD
  line?: number; // the line bet on (DD/TD: none)
  main?: number; // the main line when the alt was logged
  playerId: string;
  player: string;
  team: string; // abbr
  opp: string; // abbr
  start: string; // tip-off / kickoff ISO
  book: string;
  odds: number; // American, price when logged
  prob: number; // our chance of this side
  edge: number; // fraction, e.g. 0.31
  stake: number;
  proj: { pts?: number; reb?: number; ast?: number; mean?: number };
  projFile?: string;
  close?: { book: string; odds: number; at: string }; // best price for the same bet last seen before the start
  status: "open" | "won" | "lost" | "push" | "void";
  result?: Record<string, number>; // box score stats used to grade (min: minutes; 0 = did not play)
  actual?: number; // alt: the stat total that was graded
  profit?: number;
  scratched?: string[]; // teammates the projections counted on whose absence made this one wrong; empty = checked, none
  surprise?: string[]; // NBA teammates who started but were projected like bench players
  scratchRule?: number; // which version of the rule tagged it; older ones are checked again
}

/** The player's game log, opened on this bet's market, line and side. */
export const gameLogHref = (b: Pick<PaperBet, "playerId" | "market" | "line" | "side">) =>
  `/player/${b.playerId}?market=${b.market}${b.line != null ? `&line=${b.line}` : ""}&side=${b.side}&from=paper`;

/** Both teams in one name, the same from either side: "HOU vs LAL". Bets don't say who was home. */
export const gameOf = (b: Pick<PaperBet, "team" | "opp">) => [b.team, b.opp].sort().join(" vs ");

export const kindOf = (b: PaperBet) => b.kind ?? "doubles";
export const PAPER_FLOOR = 0.25;
export const DEFENSE_FLOOR = 0.2; // NBA steals, blocks, steals + blocks and turnovers, as on Plays
export const floorFor = (market: string) => (groupOf(market) === "defense" ? DEFENSE_FLOOR : PAPER_FLOOR);
export const ATD_FLOOR = 0.001; // Anytime TD "Yes"
export const STAKE: Record<Sport, number> = { NBA: 25, NFL: 30, CFB: 30 };
/** Everything under Alternates (alt lines, double-doubles, triple-doubles) is half a unit; Anytime TDs follow the TD Allocation table; the rest is a full unit. Star ladders split theirs: ladderStakes. */
export const stakeFor = (kind: ReturnType<typeof kindOf>, sport: Sport, b?: Pick<PaperBet, "market" | "side" | "odds" | "edge">) =>
  b && isAtdYes(b.market, b.side) ? atdStake(b.odds, b.edge) : STAKE[sport] * (kind === "alt" || kind === "doubles" ? 0.5 : 1);
export const ALT_MAX_ODDS = 2000;
/** Star ladders stop here: on past games, rungs at +1000 and longer lost about 40% in both sports. */
export const STAR_MAX_ODDS = 500;
/** One unit across a whole ladder, split so every rung pays back about the same. To the quarter, adding up to the unit exactly. */
export function ladderStakes(unit: number, odds: number[]): number[] {
  const w = odds.map((o) => 1 / americanToDecimal(o)), sum = w.reduce((a, b) => a + b, 0);
  const out = w.map((x) => Math.round((unit * x * 4) / sum) / 4);
  if (out.length) out[0] += unit - out.reduce((a, b) => a + b, 0);
  return out;
}

type Box = Record<string, number>;
const win = (b: Pick<PaperBet, "stake" | "odds">) => ({ status: "won" as const, profit: +(b.stake * (americanToDecimal(b.odds) - 1)).toFixed(2) });
const lose = (b: Pick<PaperBet, "stake">) => ({ status: "lost" as const, profit: -b.stake });

/** Double-double / triple-double: counts pts / reb / ast of 10+. No box or no minutes = void. */
export function gradeBet(b: Pick<PaperBet, "market" | "side" | "stake" | "odds">, box: { pts: number; reb: number; ast: number; min: number } | null): { status: PaperBet["status"]; profit: number } {
  if (!box || box.min <= 0) return { status: "void", profit: 0 };
  const tens = [box.pts, box.reb, box.ast].filter((x) => x >= 10).length;
  const hit = tens >= (b.market === "dd" ? 2 : 3);
  return (b.side === "over" ? hit : !hit) ? win(b) : lose(b);
}

/** Alt line: sum the market's stats and compare to the line. Player missing from the box score = void. */
export function gradeAlt(b: Pick<PaperBet, "side" | "stake" | "odds" | "line">, stats: string[], box: Box | null): { status: PaperBet["status"]; profit: number; actual?: number } {
  if (!box || box.min === 0 || b.line == null) return { status: "void", profit: 0 };
  const actual = stats.reduce((a, k) => a + (box[k] ?? 0), 0);
  if (actual === b.line) return { status: "push", profit: 0, actual };
  return { ...((b.side === "over" ? actual > b.line : actual < b.line) ? win(b) : lose(b)), actual };
}

/** Closing line value: how much better our price was than the last price before the start. */
export function clv(b: PaperBet): number | null {
  if (!b.close) return null;
  return americanToDecimal(b.odds) / americanToDecimal(b.close.odds) - 1;
}

/** The lineup wasn't the one the projections were made for, so the bet was priced for the wrong game. */
export const scratchHit = (b: PaperBet) => !!b.scratched?.length || !!b.surprise?.length;

export interface PaperSummary { bets: number; won: number; lost: number; voided: number; open: number; staked: number; profit: number; roi: number | null; avgEdge: number | null; avgClv: number | null }

export function summarizePaper(bets: PaperBet[]): PaperSummary {
  const settled = bets.filter((b) => b.status === "won" || b.status === "lost");
  const staked = settled.reduce((a, b) => a + b.stake, 0);
  const profit = settled.reduce((a, b) => a + (b.profit ?? 0), 0);
  const clvs = bets.map(clv).filter((x): x is number => x != null);
  return {
    bets: bets.length,
    won: bets.filter((b) => b.status === "won").length,
    lost: bets.filter((b) => b.status === "lost").length,
    voided: bets.filter((b) => b.status === "void" || b.status === "push").length,
    open: bets.filter((b) => b.status === "open").length,
    staked, profit,
    roi: staked ? profit / staked : null,
    avgEdge: bets.length ? bets.reduce((a, b) => a + b.edge, 0) / bets.length : null,
    avgClv: clvs.length ? clvs.reduce((a, b) => a + b, 0) / clvs.length : null,
  };
}

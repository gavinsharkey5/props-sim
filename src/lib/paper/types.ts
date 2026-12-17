import { americanToDecimal } from "../odds";

/** A paper (logged, not placed) bet on an NBA double-double or triple-double. */
export interface PaperBet {
  id: string; // date|playerId|market|side
  date: string; // game day, ET (YYYY-MM-DD)
  loggedAt: string;
  market: "dd" | "td";
  side: "over" | "under"; // over = Yes
  playerId: string;
  player: string;
  team: string; // abbr
  opp: string; // abbr
  start: string; // tip-off ISO
  book: string;
  odds: number; // American, price when logged
  prob: number; // our simulated chance of this side
  edge: number; // fraction, e.g. 0.31
  stake: number;
  proj: { pts?: number; reb?: number; ast?: number };
  projFile?: string; // projection file used
  close?: { book: string; odds: number; at: string }; // best price last seen before tip
  status: "open" | "won" | "lost" | "void";
  result?: { pts: number; reb: number; ast: number; min: number };
  profit?: number;
}

export const PAPER_FLOOR = 0.25;
export const PAPER_STAKE = 20;

/** Did the bet win? Counts pts / reb / ast of 10+. */
export function gradeBet(b: Pick<PaperBet, "market" | "side" | "stake" | "odds">, box: { pts: number; reb: number; ast: number; min: number } | null): { status: PaperBet["status"]; profit: number } {
  if (!box || box.min <= 0) return { status: "void", profit: 0 };
  const tens = [box.pts, box.reb, box.ast].filter((x) => x >= 10).length;
  const hit = tens >= (b.market === "dd" ? 2 : 3);
  const win = b.side === "over" ? hit : !hit;
  return win ? { status: "won", profit: +(b.stake * (americanToDecimal(b.odds) - 1)).toFixed(2) } : { status: "lost", profit: -b.stake };
}

/** Closing line value: how much better our price was than the last price before tip. */
export function clv(b: PaperBet): number | null {
  if (!b.close) return null;
  return americanToDecimal(b.odds) / americanToDecimal(b.close.odds) - 1;
}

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
    voided: bets.filter((b) => b.status === "void").length,
    open: bets.filter((b) => b.status === "open").length,
    staked, profit,
    roi: staked ? profit / staked : null,
    avgEdge: bets.length ? bets.reduce((a, b) => a + b.edge, 0) / bets.length : null,
    avgClv: clvs.length ? clvs.reduce((a, b) => a + b, 0) / clvs.length : null,
  };
}

import { moneyOn, tooThin } from "./bookPrice";
import type { EvalProp } from "./evaluate";
import { americanToProb } from "./odds";
import { placeholderOvers } from "./placeholder";
import type { Sport } from "./types";
import { unverified } from "./verified";

/** The boards' market tabs, in order. Build's list uses the same names. */
export const BOARD_MARKETS: Record<Sport, [market: string, label: string][]> = {
  NFL: [["pass_yds", "Pass Yds"], ["rush_yds", "Rush Yds"], ["rec_yds", "Rec Yds"], ["rec", "Recs"], ["anytime_td", "ATD"]],
  CFB: [["pass_yds", "Pass Yds"], ["rush_yds", "Rush Yds"], ["rec_yds", "Rec Yds"], ["rec", "Recs"], ["anytime_td", "ATD"]],
  NBA: [["pts", "Points"], ["reb", "Rebounds"], ["ast", "Assists"], ["fg3m", "Threes"]],
};

export interface BoardRung {
  line: number;
  label: string; // "50+" for a rung, "o63.5" for the main line
  main: boolean;
  book: string;
  odds: number;
  money?: number;
  link?: string;
  p?: number; // the chance it hits, when there is an edge to show
  edge: number | null; // null: no fair odds, or a bet whose fair odds were never checked
}
export interface BoardRow { e: EvalProp; rungs: BoardRung[] }

/** Shorter than this is close to a sure thing, so the rung is left out. */
const SHORTEST = -2000;

/** Whether a line is one of the round numbers books build ladders from: every 5 for yards and points, every number for the rest. */
const isRound = (market: string, line: number) => line % 1 !== 0 && (!/_yds$|^pts$/.test(market) || (line + 0.5) % 5 === 0);

/**
 * Each player's overs for one market, by game: the best price at every round number, lowest first, plus his main line.
 * Players with the highest main line come first (shortest price first for touchdowns). Placeholder prices don't count.
 */
export function boardRows(evals: EvalProp[], market: string, books: string[], minMoney: number): Map<string, BoardRow[]> {
  const byPlayer = new Map<string, EvalProp[]>();
  for (const e of evals) {
    if (e.market.key !== market) continue;
    const k = `${e.game.id}|${e.player.id}`;
    byPlayer.set(k, [...(byPlayer.get(k) ?? []), e]);
  }
  const out = new Map<string, BoardRow[]>();
  for (const props of byPlayer.values()) {
    const posted = props.find((e) => !e.prop.alt), own = posted ?? props[0];
    const fake = placeholderOvers(props.flatMap((e) => e.books)); // judged against every book, not only the ones shown
    const usable = (b: EvalProp["books"][number]) => b.over != null && books.includes(b.book) && !fake.has(b) && !tooThin(b, "over", minMoney);
    // the main line, or the closest one these books have when they post another number
    const main = posted?.books.filter(usable).map((b) => b.line).sort((a, b) => Math.abs(a - own.line) - Math.abs(b - own.line))[0];
    const by = new Map<number, BoardRung>();
    for (const e of props) for (const b of e.books) {
      const isMain = b.line === main;
      if (b.over == null || !usable(b)) continue;
      if (!isMain && (!isRound(market, b.line) || b.over < SHORTEST)) continue;
      const cur = by.get(b.line);
      if (cur && cur.odds >= b.over) continue;
      by.set(b.line, {
        line: b.line, main: isMain, label: e.market.binary ? "Anytime" : isMain ? `o${b.line}` : `${b.line + 0.5}+`,
        book: b.book, odds: b.over, money: moneyOn(b, "over") ?? undefined, link: b.overLink, ...(unverified(e, b.line) || b.edgeOver == null ? { edge: null } : { edge: b.edgeOver, p: b.pOver }),
      });
    }
    if (by.size) out.set(own.game.id, [...(out.get(own.game.id) ?? []), { e: own, rungs: [...by.values()].sort((a, b) => a.line - b.line) }]);
  }
  const rank = (r: BoardRow) => (r.e.market.binary ? americanToProb(r.rungs[0].odds) : r.e.line);
  for (const rows of out.values()) rows.sort((a, b) => rank(b) - rank(a) || a.e.player.name.localeCompare(b.e.player.name));
  return out;
}

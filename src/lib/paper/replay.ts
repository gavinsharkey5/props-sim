import type { Sport } from "../types";
import { americanToDecimal } from "../odds";
import { STAKE, STAR_MAX_ODDS, kindOf, ladderStakes, stakeFor, type PaperBet } from "./types";

/**
 * Past bets: finished games run through the Paper Trades rules afterward, from saved odds and the projection files of the time.
 * Kept in its own file per sport, apart from the live record, and packed as rows because there are thousands.
 */
export const replayPath = (sport: Sport) => `paper/replay-${sport}.json`;

const COLS = ["kind", "date", "market", "side", "line", "main", "playerId", "player", "team", "opp", "book", "odds", "prob", "edge", "stake", "status", "actual", "profit", "proj", "result", "scratched", "surprise"] as const;
export interface PackedReplay { cols: string[]; rows: unknown[][] }

/** Edges past this are stray prices nobody could have bet (+3050 on 2 rebounds), so they stay out. */
export const REPLAY_MAX_EDGE = 2;

const round = (x: number, d: number) => Number(x.toFixed(d));
export function packReplay(bets: PaperBet[]): PackedReplay {
  return {
    cols: [...COLS],
    rows: bets.filter((b) => b.edge <= REPLAY_MAX_EDGE).map((b) => COLS.map((c) => {
      if (c === "prob" || c === "edge") return round(b[c], 4);
      if (c === "proj") return kindOf(b) === "doubles" ? [b.proj.pts ?? null, b.proj.reb ?? null, b.proj.ast ?? null] : b.proj.mean == null ? null : round(b.proj.mean, 2);
      if (c === "result") return kindOf(b) === "doubles" && b.result ? [b.result.pts ?? 0, b.result.reb ?? 0, b.result.ast ?? 0] : null;
      if (c === "scratched" || c === "surprise") return b[c]?.length ? b[c] : null;
      return b[c] ?? null;
    })),
  };
}

export function unpackReplay(d: PackedReplay, sport: Sport): PaperBet[] {
  const three = (x: unknown) => { const [pts, reb, ast] = x as (number | null)[]; return { pts: pts ?? undefined, reb: reb ?? undefined, ast: ast ?? undefined }; };
  return d.rows.map((r, i) => {
    const o = Object.fromEntries(d.cols.map((c, j) => [c, r[j] ?? undefined])) as Record<string, unknown>;
    return {
      ...o, id: `replay-${sport}-${i}`, sport, loggedAt: "", start: `${o.date}T23:59:00Z`,
      proj: Array.isArray(o.proj) ? three(o.proj) : { mean: o.proj }, result: o.result ? three(o.result) : undefined,
    } as unknown as PaperBet;
  });
}

export const isPast = (b: PaperBet) => b.id.startsWith("replay-");

/** Past bets at today's stakes. Star ladders also follow today's rule: two or more rungs up to +500, sharing one unit. */
export function restake(bets: PaperBet[], sport: Sport): PaperBet[] {
  const at = (b: PaperBet, stake: number): PaperBet => ({ ...b, stake, profit: b.status === "won" ? +(stake * (americanToDecimal(b.odds) - 1)).toFixed(2) : b.status === "lost" ? -stake : 0 });
  const ladders = new Map<string, PaperBet[]>(), out: PaperBet[] = [];
  for (const b of bets) {
    if (kindOf(b) !== "star") { out.push(at(b, stakeFor(kindOf(b), sport, b))); continue; }
    if (b.odds > STAR_MAX_ODDS) continue;
    const k = `${b.date}|${b.playerId}|${b.market}`;
    ladders.set(k, [...(ladders.get(k) ?? []), b]);
  }
  for (const rungs of ladders.values()) {
    if (rungs.length < 2) continue;
    rungs.sort((a, b) => (a.line ?? 0) - (b.line ?? 0)); // lowest first, like the live ladders
    const stakes = ladderStakes(STAKE[sport], rungs.map((b) => b.odds));
    rungs.forEach((b, i) => out.push(at(b, stakes[i])));
  }
  return out;
}

/** How often settled bets won, and how often our numbers said they would. */
export function winRates(bets: PaperBet[]): { won: number; expected: number } | null {
  const s = bets.filter((b) => b.status === "won" || b.status === "lost");
  return s.length ? { won: s.filter((b) => b.status === "won").length / s.length, expected: s.reduce((a, b) => a + b.prob, 0) / s.length } : null;
}

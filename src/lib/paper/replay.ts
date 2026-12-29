import type { Sport } from "../types";
import { kindOf, type PaperBet } from "./types";

/**
 * Season Replay: past games run through the Paper Trades rules afterward, from saved odds and the projection files of the time.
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

const TYPES = ["Main Lines", "Anytime TDs", "Alternates", "Double & Triple-Doubles", "Star Ladders"] as const;
export type ReplayType = (typeof TYPES)[number];
export const REPLAY_TYPES: readonly ReplayType[] = TYPES;
export function replayType(b: PaperBet): ReplayType {
  if (b.market === "anytime_td") return "Anytime TDs";
  const k = kindOf(b);
  return k === "doubles" ? "Double & Triple-Doubles" : k === "alt" ? "Alternates" : k === "star" ? "Star Ladders" : "Main Lines";
}

/** How often settled bets won, and how often our numbers said they would. */
export function winRates(bets: PaperBet[]): { won: number; expected: number } | null {
  const s = bets.filter((b) => b.status === "won" || b.status === "lost");
  return s.length ? { won: s.filter((b) => b.status === "won").length / s.length, expected: s.reduce((a, b) => a + b.prob, 0) / s.length } : null;
}

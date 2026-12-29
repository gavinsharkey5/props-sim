import { kindOf, type PaperBet } from "./types";

/** What this browser has already told you about: bets logged up to `logged` (`ladder` for the rungs you add yourself), and the ones that were still open then. */
export interface PaperSeen { logged: string; ladder?: string; open: string[] }
export interface PaperNews { added: { sport: string; count: number; games: string[] }[]; settled: number; won: number; lost: number; profit: number }

const mine = (b: PaperBet) => kindOf(b) === "ladder";
const last = (bets: PaperBet[]) => bets.reduce((a, b) => (b.loggedAt > a ? b.loggedAt : a), "");
export const seenNow = (bets: PaperBet[]): PaperSeen => ({
  logged: last(bets.filter((b) => !mine(b))),
  ladder: last(bets.filter(mine)),
  open: bets.filter((b) => b.status === "open").map((b) => b.id),
});

/** New and settled bets since `seen`, or null when nothing changed. Ladder rungs you added only count once they settle. */
export function paperNews(bets: PaperBet[], seen: PaperSeen): PaperNews | null {
  const isNew = (b: PaperBet) => b.loggedAt > (mine(b) ? seen.ladder ?? "" : seen.logged);
  const fresh = bets.filter((b) => !mine(b) && isNew(b));
  const was = new Set(seen.open);
  const done = bets.filter((b) => b.status !== "open" && (was.has(b.id) || isNew(b)));
  if (!fresh.length && !done.length) return null;
  const by = new Map<string, { count: number; games: Set<string> }>();
  for (const b of fresh) {
    const k = b.sport ?? "NBA", g = by.get(k) ?? { count: 0, games: new Set<string>() };
    g.count++;
    g.games.add([b.team, b.opp].sort().join("–"));
    by.set(k, g);
  }
  return {
    added: [...by].map(([sport, g]) => ({ sport, count: g.count, games: [...g.games] })),
    settled: done.length,
    won: done.filter((b) => b.status === "won").length,
    lost: done.filter((b) => b.status === "lost").length,
    profit: done.reduce((a, b) => a + (b.profit ?? 0), 0),
  };
}

import { hashStr, rng } from "../dist";
import { probToAmerican } from "../odds";
import { BOOKS, type BookGameLine, type Game } from "../types";

const EXCHANGE = ["exchange", "prediction"];

/** Sample moneylines, spreads and totals that agree with each sample game's spread and total. `tick` nudges a price now and then. */
export function mockGameLines(games: Game[], tick = 0): Record<string, BookGameLine[]> {
  return Object.fromEntries(games.map((g) => {
    const home = 1 / (1 + Math.exp((g.spread ?? 0) * (g.sport === "NBA" ? 0.15 : 0.16)));
    return [g.id, BOOKS.filter((b) => b.key !== "bet365" && b.key !== "pinnacle").map((b) => {
      const r = rng(hashStr(`${g.id}|${b.key}|${Math.floor(tick / 5)}`)), ex = EXCHANGE.includes(b.type);
      const vig = ex ? 0.012 : 0.022;
      const pair = (p: number) => {
        const lean = (r() - 0.5) * 0.025, at = (x: number) => Math.round(probToAmerican(Math.min(0.97, Math.max(0.02, x + vig))));
        return { a: at(1 - p + lean), b: at(p - lean), ...(ex && b.key !== "polymarket" ? { aMoney: Math.round(20 + r() * 4000), bMoney: Math.round(20 + r() * 4000) } : {}) };
      };
      const move = () => (r() < 0.2 ? (r() < 0.5 ? -0.5 : 0.5) : 0);
      return { book: b.key, updated: new Date(Math.floor(Date.now() / 60000) * 60000).toISOString(), ml: pair(home), spread: { point: (g.spread ?? 0) + move(), ...pair(0.5) }, total: { point: g.total + move(), ...pair(0.5) } };
    })];
  }));
}

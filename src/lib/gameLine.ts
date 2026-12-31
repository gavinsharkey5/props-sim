import type { Game } from "./types";

type Books = { markets: { key: string; outcomes: { name: string; point?: number }[] }[] }[];

/** The home spread and the total, each from the first book that has it. No book has it: spread null, total 0. */
export function linesFrom(books: Books | undefined, homeTeam: string): Pick<Game, "spread" | "total"> {
  const first = (key: string, team?: string) => {
    for (const b of books ?? []) {
      const point = b.markets.find((m) => m.key === key)?.outcomes.find((o) => !team || o.name === team)?.point;
      if (point != null) return point;
    }
    return null;
  };
  return { spread: first("spreads", homeTeam), total: first("totals") ?? 0 };
}

/** The spread as people say it: the favorite and its number, or a pick'em. Null when no book has posted one. */
export function favorite(g: Pick<Game, "spread" | "total">): { side: "home" | "away" | null; text: string } | null {
  if (g.spread == null || (!g.spread && !g.total)) return null; // odds saved before spreads could be null have 0 for both
  if (!g.spread) return { side: null, text: "PK" };
  return { side: g.spread < 0 ? "home" : "away", text: `-${Math.abs(g.spread)}` };
}

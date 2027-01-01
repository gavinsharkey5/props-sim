"use client";
import type { EvalProp, Side } from "@/lib/evaluate";
import { POLY } from "@/lib/polymarket";
import { usePolyMoney } from "@/lib/polyMoney";
import { Liquidity, cx } from "./ui";

interface Props { e: Pick<EvalProp, "player" | "market" | "game">; book: string; line: number; side: Side; odds: number | null | undefined; money?: number | null; className?: string }

/** Money available at a price in an opened prop. Polymarket's is looked up when this appears, so never use it in a closed row: there are thousands. */
export default function BookMoney(p: Props) {
  if (p.odds == null) return null;
  return p.book === POLY && p.money == null ? <Poly {...p} odds={p.odds} /> : <Liquidity money={p.money} className={p.className} />;
}

function Poly({ e, line, side, odds, className }: Props & { odds: number }) {
  const m = usePolyMoney({ sport: e.game.sport, gameId: e.game.id, playerId: e.player.id, market: e.market.key, line, side, odds });
  if (typeof m === "number") return <Liquidity money={m} className={className} />;
  const why = m ? "Checking how much is available at Polymarket" : "Polymarket doesn't show this price right now";
  return <span className={cx("whitespace-nowrap text-[11.5px] text-dim", m && "animate-pulse", className)} title={why}><span aria-hidden>{m ? "$…" : "$–"}</span><span className="sr-only">{why}</span></span>;
}

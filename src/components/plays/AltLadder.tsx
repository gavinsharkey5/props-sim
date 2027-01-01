"use client";
import { useState } from "react";
import type { EdgeOpp } from "@/lib/edges";
import type { Side } from "@/lib/evaluate";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import type { Play, Rung } from "@/lib/plays";
import { isOldPrice, priceAge } from "@/lib/bookPrice";
import { useNow } from "@/lib/useNow";
import { PickButton } from "../edges/common";
import BookMoney from "../BookMoney";
import FeeNote from "../FeeNote";
import { IChevronDown } from "../icons";
import Unverified from "../Unverified";
import { BookBadge, cx, fmtLine } from "../ui";

const FIRST = 8; // rungs shown before "more lines"
const GRID = "grid grid-cols-[40px_minmax(0,1fr)_52px_30px_62px] items-center gap-x-1.5 @[640px]:grid-cols-[64px_64px_190px_72px_64px_62px] @[640px]:justify-between @[640px]:gap-x-3";

/** The ladder under an alt line row on Plays, or a Player Cards row with alt lines: the best price at every rung, and every other book's price one click away. */
export default function AltLadder({ id, rungs, side, line, main, fmt, showFair, toOpp }: { id: string; rungs: Rung[]; side: Side; line: number /* the row's own line */; main?: number; fmt: OddsFormat; showFair: boolean; toOpp: (pl: Play) => EdgeOpp }) {
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const now = useNow();
  const n = Math.max(FIRST, rungs.findIndex((r) => r.line === line) + 1); // the row's own line always shows
  const price = (r: Rung, i: number) => {
    const x = r.prices[i];
    return {
      // phones have no room for a name beside a rung's best price: logo only there, full names in the opened list
      odds: (
        <span className={cx("min-w-0", i > 0 && "col-span-2 @[640px]:col-span-1", isOldPrice(x.updated, x.e.game.start, now) && "opacity-50")}>
        <span title={priceAge(x.updated, now) && `Checked ${priceAge(x.updated, now)} ago`.replace("now ago", "just now")} className="flex min-w-0 items-center gap-1.5 @[640px]:gap-2">
          <b className="text-strong @[640px]:w-[46px] @[640px]:text-right">{formatOdds(x.odds, fmt)}</b>
          {i === 0 && <BookBadge book={x.book} size="sm" iconOnly className="shrink-0 @[640px]:hidden!" />}
          <BookBadge book={x.book} size="sm" className={cx("text-[12px]! text-fg @[640px]:text-[13px]!", i === 0 && "hidden! @[640px]:inline-flex!")} />
          <BookMoney e={x.e} book={x.book} line={r.line} side={side} odds={x.odds} money={x.money} className="text-[11px]! ml-auto @[640px]:ml-0 @[640px]:text-[12px]!" />
          {i > 0 && <span className="shrink-0 text-[12px] text-dim">{priceAge(x.updated, now)}</span>}
        </span>
        </span>
      ),
      edge: <span className={cx("text-right font-semibold @[640px]:text-center", showFair ? "text-strong" : x.edge > 0 ? "text-pos" : "text-muted")}>{showFair ? formatOdds(probToAmerican(r.p), fmt) : formatPct(x.edge, 1)}</span>,
      pick: x.edge > 0 ? <span className="flex justify-end" onClick={(ev) => ev.stopPropagation()}><PickButton compact o={toOpp({ e: x.e, side, line: r.line, edge: x.edge, p: r.p, books: [x] })} /></span> : <span />,
    };
  };
  return (
    <div id={id} onClick={(ev) => ev.stopPropagation()} className="col-span-full mt-1 cursor-default rounded-lg border border-line bg-bg px-2 py-2 text-[13px] @[640px]:px-3 tabular-nums">
      <div className={cx(GRID, "pb-1 text-[12px] font-medium text-dim")}>
        <span>{side === "over" ? "Over" : "Under"}</span><span className="hidden text-center @[640px]:block">Chance</span><span className="whitespace-nowrap @[640px]:text-center">Best Price</span><span className="text-right @[640px]:text-center">{showFair ? "Fair" : "Edge"}</span><span className="text-center"><span className="hidden @[640px]:inline">Books</span></span><span />
      </div>
      <ul>
        {(all ? rungs : rungs.slice(0, n)).map((r) => {
          const on = open === r.line, more = r.prices.length > 1, best = price(r, 0);
          const toggle = () => setOpen(on ? null : r.line);
          return (
            <li key={r.line} className="border-t border-line">
              <div onClick={more ? toggle : undefined} className={cx(GRID, "-mx-2 rounded-md px-2 py-1", more && "cursor-pointer hover:bg-panel-2/60", r.line === line && "bg-panel-2")}>
                <span className="font-semibold text-strong">{fmtLine(r.line)}{r.line === main && <span className="block text-[10.5px] font-medium leading-none text-dim">main</span>}<Unverified e={r.prices[0].e} line={r.line} className="block whitespace-normal! text-[10.5px] leading-none" /></span>
                <span className="hidden text-center text-muted @[640px]:block">{(r.p * 100).toFixed(0)}%</span>
                {best.odds}{best.edge}
                {more ? (
                  <button aria-expanded={on} aria-label={`${on ? "Hide" : "Show"} all ${r.prices.length} books at ${fmtLine(r.line)}`} onClick={(ev) => { ev.stopPropagation(); toggle(); }} className="flex h-7 items-center justify-end gap-1 text-muted hover:text-fg @[640px]:justify-center">
                    {r.prices.length}<IChevronDown className={cx("h-3.5 w-3.5 transition-transform", on && "rotate-180")} />
                  </button>
                ) : <span className="pr-[18px] text-right text-dim @[640px]:text-center">1</span>}
                {best.pick}
              </div>
              {on && (
                <ul className="mb-1.5">
                  {r.prices.slice(1).map((x, i) => { const c = price(r, i + 1); return <li key={x.book} className={cx(GRID, "py-0.5")}><span className="hidden @[640px]:block" /><span className="hidden @[640px]:block" />{c.odds}{c.edge}<span />{c.pick}</li>; })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {rungs.length > n && <button onClick={() => setAll(!all)} aria-expanded={all} className="w-full border-t border-line pb-0.5 pt-2 text-left font-medium text-muted hover:text-fg">{all ? "Show Fewer" : `${rungs.length - n} More ${rungs.length - n === 1 ? "Line" : "Lines"}`}</button>}
      <FeeNote books={rungs.flatMap((r) => r.prices.map((x) => x.book))} className="border-t border-line pt-1.5" />
    </div>
  );
}

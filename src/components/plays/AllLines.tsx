"use client";
import { useState } from "react";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import type { EdgeOpp } from "@/lib/edges";
import type { Side } from "@/lib/evaluate";
import { isOldPrice, priceAge } from "@/lib/bookPrice";
import { useNow } from "@/lib/useNow";
import type { AltStep, LadderRow } from "../PlayerView";
import { PickButton } from "../edges/common";
import { hitLabel, recentHit } from "@/lib/recent";
import BookMoney from "../BookMoney";
import FeeNote from "../FeeNote";
import Unverified from "../Unverified";
import { BookBadge, cx, fmtLine } from "../ui";
import { IArrowDown, IArrowUp } from "../icons";

const GRID = "grid grid-cols-[52px_42px_72px_56px_62px] items-center justify-between gap-x-1";

/** Every posted line for one market, from the main line up. Click a line for each book's price. */
export default function AllLines({ rows, main, side0, fmt, showFair, altOpp }: { rows: LadderRow[]; main: number; side0: Side; fmt: OddsFormat; showFair: boolean; altOpp: (a: AltStep) => EdgeOpp }) {
  const [side, setSide] = useState<Side>(side0);
  const [openLine, setOpenLine] = useState<number | null>(null);
  const ap = useApp((s) => s.altPrefs);
  const now = useNow();
  const list = rows.filter((l) => l[side]);
  const free = rows.some((l) => l[side]?.est); // no fair odds: how often each line has hit instead
  const value = (s: AltStep) => (s.est ? hitLabel(recentHit(s.e, s.line, side)) : showFair ? formatOdds(probToAmerican(s.p), fmt) : formatPct(s.edge, 1));
  const cls = (s: AltStep) => (s.est || showFair ? "text-strong" : s.edge * 100 >= ap.threshold ? "text-pos" : "text-muted");
  return (
    <div>
      <div role="tablist" aria-label="Side" className="flex gap-1">
          {(["over", "under"] as Side[]).map((s) => <button key={s} role="tab" aria-selected={side === s} onClick={() => setSide(s)} className={cx("flex h-7 items-center gap-1 rounded-md px-2.5 text-[13px] font-semibold capitalize", side === s ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>{s === "over" ? <IArrowUp className="h-3.5 w-3.5" /> : <IArrowDown className="h-3.5 w-3.5" />}{s}</button>)}
      </div>
      <div className={cx(GRID, "mt-2.5 text-center text-[12px] text-dim")}>
        <span className="text-left">Line</span><span>{free ? "Implied" : "Chance"}</span><span>Price</span><span>{free ? "Last 10" : showFair ? "Fair" : "Edge"}</span><span />
      </div>
      <ul className="mt-1.5 text-[13.5px] tabular-nums">
        {list.map((l) => {
          const s = l[side]!, books = l.all.filter((b) => b[side]), on = openLine === l.line;
          return (
            <li key={l.line} className="border-t border-line">
              <div className={cx(GRID, "py-1.5")}>
                <button onClick={() => setOpenLine(on ? null : l.line)} aria-expanded={on} title={l.line === main ? "Main line. Click for every book" : "Click for every book"} className={cx("text-left font-semibold hover:underline", l.line === main ? "text-strong" : "text-fg")}>{fmtLine(l.line)}{l.line === main && <span className="block text-[10.5px] font-medium leading-none text-dim">main</span>}<Unverified e={s.e} line={l.line} className="block text-[10.5px] leading-none" /></button>
                <span className="text-center text-muted">{(s.p * 100).toFixed(0)}%</span>
                <span className="flex min-w-0 items-center justify-center gap-1.5 font-bold text-strong">{formatOdds(s.odds, fmt)}<BookBadge book={s.book} size="sm" iconOnly /></span>
                <span className={cx("text-center font-semibold", cls(s))}>{value(s)}</span>
                {s.edge > 0 || s.est ? <PickButton o={altOpp(s)} compact /> : <span />}
              </div>
              {on && (
                <ul className="mb-2 space-y-1 rounded-lg bg-panel-2 px-3 py-2 text-[13px]">
                  {books.map((b) => { const x = b[side]!; return <li key={b.book} className={cx("flex items-center gap-3", isOldPrice(x.updated, x.e.game.start, now) && "opacity-50")}><BookBadge book={b.book} size="sm" className="flex-1 text-muted" /><BookMoney e={x.e} book={b.book} line={l.line} side={side} odds={x.odds} money={x.money} className="text-[12px]!" /><span className="whitespace-nowrap text-[12px] text-dim">{priceAge(x.updated, now)}</span><b className="w-11 text-right text-strong">{formatOdds(x.odds, fmt)}</b><span className={cx("w-14 text-right", cls(x))}>{value(x)}</span></li>; })}
                </ul>
              )}
            </li>
          );
        })}
        {!list.length && <li className="py-3 text-muted">No {side} prices at your books.</li>}
      </ul>
      <FeeNote books={list.flatMap((l) => l.all.filter((b) => b[side]).map((b) => b.book))} className="border-t border-line pt-1.5" />
    </div>
  );
}

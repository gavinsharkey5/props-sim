"use client";
import type { EvalProp, Side } from "@/lib/evaluate";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import type { BookLine } from "@/lib/plays";
import { isOldPrice, priceAge } from "@/lib/bookPrice";
import { useNow } from "@/lib/useNow";
import BookMoney from "../BookMoney";
import FeeNote from "../FeeNote";
import { IChevronDown } from "../icons";
import { BookBadge, Liquidity, cx, fmtLine } from "../ui";

/** The small arrow beside a row's price. The row itself still opens the player's details. */
export function BookLinesToggle({ open, id, label, ladder, onToggle }: { open: boolean; id: string; label: string; ladder?: boolean /* opens an alt ladder instead */; onToggle: () => void }) {
  return (
    <button aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`${open ? "Hide" : "Show"} ${ladder ? "the alt line ladder" : "every book's main line"} for ${label}`} title={ladder ? (open ? "Hide ladder" : "Every alt line") : open ? "Hide books" : "Main line at each book"}
      onClick={(ev) => { ev.stopPropagation(); onToggle(); }} className={cx("-my-1 -ml-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-line hover:text-fg", open ? "text-fg" : "text-muted")}>
      <IChevronDown className={cx("h-4 w-4 transition-transform", open && "rotate-180")} />
    </button>
  );
}

/** The best price's book as one button: logo, name, the money available there (prediction markets only) and an arrow that opens every book, or the alt ladder. Plain, with no arrow, when there is nothing to open. */
export function BookChip({ book, money, open, id, label, ladder, onToggle }: { book: string; money?: number | null; open: boolean; id: string; label: string; ladder?: boolean; onToggle?: () => void }) {
  const cls = "flex h-7 min-w-0 items-center gap-1 rounded-md border px-1.5 @[640px]:w-full";
  const inside = <><BookBadge book={book} size="sm" className="gap-1! text-[12.5px]! text-fg" /><Liquidity money={money} className="ml-auto text-[11.5px]! text-muted!" /></>;
  if (!onToggle) return <span className={cx(cls, "border-line")}>{inside}</span>;
  return (
    <button aria-expanded={open} aria-controls={open ? id : undefined} title={ladder ? (open ? "Hide ladder" : "Every alt line") : open ? "Hide books" : "Main line at each book"}
      onClick={(ev) => { ev.stopPropagation(); onToggle(); }} className={cx(cls, open ? "border-line-2 bg-line" : "border-line bg-panel-2 hover:bg-line")}>
      {inside}
      <span className="sr-only">{`. ${open ? "Hide" : "Show"} ${ladder ? "the alt line ladder" : "every book's main line"} for ${label}`}</span>
      <IChevronDown className={cx("h-3 w-3 shrink-0 text-muted transition-transform", money == null && "ml-auto", open && "rotate-180")} />
    </button>
  );
}

/** Each book's own main line and prices, under a main-line row on Plays or Player Cards. `e` is the main prop. */
export default function BookLines({ id, e, side, lines, fmt, showFair }: { id: string; e: EvalProp; side: Side; lines: BookLine[]; fmt: OddsFormat; showFair: boolean }) {
  const yesNo = e.market.binary;
  const now = useNow();
  const aged = lines.some((b) => b.updated); // sample data has no times
  const priced = lines.some((b) => b.edge != null); // no projections: no edge column
  const price = (s: Side, x: number | null) => <td className={cx("py-1 text-right", s === side ? "font-bold text-strong" : "text-muted")}>{x != null ? formatOdds(x, fmt) : "—"}</td>;
  return (
    <div id={id} onClick={(ev) => ev.stopPropagation()} className="col-span-full mt-1 cursor-default rounded-lg border border-line bg-bg px-3 py-2 max-sm:px-2">
      <table className="w-full table-fixed text-[13px] tabular-nums max-sm:text-[12px]">
        <caption className="sr-only">{e.player.name} {e.market.label}: main line at each book</caption>
        <thead className="text-[12px] text-dim">
          <tr>
            <th scope="col" className="pb-1 text-left font-medium">Book</th>
            {!yesNo && <th scope="col" className="w-[10%] pb-1 text-right font-medium sm:w-[15%]">Line</th>}
            <th scope="col" className={cx("pb-1 text-right font-medium sm:w-[15%]", yesNo ? "w-[16%]" : "w-[13%]")}>{yesNo ? "Yes" : "Over"}</th>
            <th scope="col" className={cx("pb-1 text-right font-medium sm:w-[15%]", yesNo ? "w-[16%]" : "w-[13%]")}>{yesNo ? "No" : "Under"}</th>
            {aged && <th scope="col" className="w-[9%] pb-1 text-right font-medium" title="How long ago each price was checked. Old prices are faded.">Age</th>}
            {priced && <th scope="col" className="w-[17%] pb-1 text-right font-medium" title={`For the ${yesNo ? (side === "over" ? "yes" : "no") : side}, at each book's own line`}>{showFair ? "Fair" : "Edge"}</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((b) => (
            <tr key={b.book} className={cx("border-t border-line", isOldPrice(b.updated, e.game.start, now) && "opacity-50")}>
              <td className="py-1"><span className="flex items-center gap-2 max-sm:gap-0.5"><BookBadge book={b.book} size="sm" className="text-[13px]! text-fg max-sm:gap-0.5! max-sm:text-[11px]!" /><BookMoney e={e} book={b.book} line={b.line} side={side} odds={b[side]} money={side === "over" ? b.overMoney : b.underMoney} className="text-[12px]! max-sm:text-[10px]!" /></span></td>
              {!yesNo && <td className={cx("py-1 text-right font-semibold", b.line === e.line ? "text-fg" : "text-warn")} title={b.line === e.line ? undefined : `Most books have ${fmtLine(e.line)}`}>{fmtLine(b.line)}</td>}
              {price("over", b.over)}
              {price("under", b.under)}
              {aged && <td className="whitespace-nowrap py-1 text-right text-dim">{priceAge(b.updated, now)}</td>}
              {priced && <td className={cx("py-1 text-right font-semibold", showFair ? "text-strong" : (b.edge ?? 0) > 0 ? "text-pos" : "text-muted")}>{showFair ? (b.p != null ? formatOdds(probToAmerican(b.p), fmt) : "—") : b.edge != null ? formatPct(b.edge, 1) : "—"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <FeeNote books={lines.map((b) => b.book)} className="border-t border-line pt-1.5" />
    </div>
  );
}

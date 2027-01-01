"use client";
import { Fragment } from "react";
import { useApp } from "@/store/app";
import { ATD_EDGE_BANDS, ATD_TABLE, atdCell } from "@/lib/atd";
import type { EvalProp } from "@/lib/evaluate";
import { Headshot, TINTS, cx } from "./ui";
import { ICard, IGrid, IList } from "./icons";
import { money } from "./plays/common";

export type AtdView = "heat" | "photos" | "bars";
const VIEWS: { key: AtdView; label: string; title: string; icon: React.ReactNode }[] = [
  { key: "heat", label: "Heat Map", title: "Darker green = more of today's money", icon: <IGrid className="h-4 w-4" /> },
  { key: "photos", label: "Photos", title: "Who is in each box", icon: <ICard className="h-4 w-4" /> },
  { key: "bars", label: "Bars", title: "Money by odds range", icon: <IList className="h-4 w-4" /> },
];
interface Bet { e: EvalProp; odds: number; edge: number; usd: number }
interface Cell { bets: Bet[]; usd: number }

const players = (n: number) => `${n} ${n === 1 ? "player" : "players"}`;
const total = (cells: Cell[]) => cells.reduce((n, c) => n + c.usd, 0);

/** Switches the table's look. Sits in the filter row; icons only on phones, where the row is tight. */
export function AtdViewSwitch() {
  const view = useApp((s) => s.grid.atdView) ?? "heat";
  const setGrid = useApp((s) => s.setGrid);
  return (
    <div role="radiogroup" aria-label="Stake table look" className="flex h-9 shrink-0 items-center rounded-lg bg-panel p-0.5">
      {VIEWS.map((v) => (
        <button key={v.key} type="button" role="radio" aria-checked={view === v.key} aria-label={v.label} title={v.title} onClick={() => setGrid({ atdView: v.key })}
          className={cx("flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold", view === v.key ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>
          {v.icon}<span className="hidden sm:inline">{v.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Today's Anytime TD bets in the user's stake table (odds down, edge across), in one of three looks. */
export default function AtdStakeTable({ bets }: { bets: Bet[] }) {
  const view = useApp((s) => s.grid.atdView) ?? "heat";
  const grid: Cell[][] = ATD_TABLE.map((r) => r.stakes.map(() => ({ bets: [], usd: 0 })));
  for (const b of [...bets].sort((x, y) => y.edge - x.edge)) { // best edges first, so they get the photos
    const [i, j] = atdCell(b.odds, b.edge);
    grid[i][j].bets.push(b);
    grid[i][j].usd += b.usd;
  }
  const topCell = Math.max(1, ...grid.flat().map((c) => c.usd)), topRow = Math.max(1, ...grid.map(total));
  const totals = view !== "photos", bars = view === "bars";
  const rule = "border-t border-line";

  return (
    <div className="overflow-x-auto rounded-xl bg-panel p-2 sm:p-3">
      <table className={cx("w-full table-fixed text-center text-[13px]", !bars && "border-separate border-spacing-1 sm:border-spacing-1.5")}>
        <colgroup><col className="w-[92px] sm:w-[17%]" />{ATD_EDGE_BANDS.map((b) => <col key={b} />)}{totals && <col className="w-[60px] sm:w-[15%]" />}</colgroup>
        <thead className="text-[13px] text-strong">
          <tr>
            <th rowSpan={2} className="font-semibold">Odds</th>
            <th colSpan={ATD_EDGE_BANDS.length} className="pb-1 pt-0.5 font-semibold">Edge</th>
            {totals && <th rowSpan={2} className="font-semibold">Total</th>}
          </tr>
          <tr>{ATD_EDGE_BANDS.map((b, j) => <th key={b} className="pb-1.5 text-[12px] font-semibold"><span className={cx("inline-block whitespace-nowrap rounded-md px-1 py-0.5 tabular-nums sm:px-1.5", TINTS[j === ATD_EDGE_BANDS.length - 1 ? 0 : 2 - j])}>{b}</span></th>)}</tr>
        </thead>
        <tbody>
          {ATD_TABLE.map((row, i) => {
            const sum = total(grid[i]), n = grid[i].reduce((x, c) => x + c.bets.length, 0);
            return (
              <Fragment key={row.odds}>
                <tr>
                  <th scope="row" className={cx("whitespace-nowrap text-[12px] font-semibold text-strong sm:text-[13px]", bars && `${rule} pt-2.5`)}>{row.odds}</th>
                  {row.stakes.map((stake, j) => {
                    const c = grid[i][j], names = c.bets.map((b) => b.e.player.name).join(", ");
                    if (bars) return (
                      <td key={j} title={names || undefined} className={cx("pt-2.5 tabular-nums", rule)}>
                        <span className={cx("whitespace-nowrap", stake.length > 6 && "max-sm:text-[11px]", c.bets.length ? "font-bold text-strong" : "text-dim")}>{stake}</span>{c.bets.length > 0 && <span className="ml-1 text-[12px] text-muted">×{c.bets.length}</span>}
                      </td>
                    );
                    return (
                      <td key={j} title={names || undefined}
                        className={cx("h-[62px] rounded-lg px-0.5 py-1.5", c.bets.length ? view === "photos" && "bg-panel-2" : "border border-dashed border-line-2")}
                        style={view === "heat" && c.bets.length ? { background: `color-mix(in srgb, var(--color-pos) ${Math.round(10 + 40 * Math.sqrt(c.usd / topCell))}%, var(--color-panel))` } : undefined}>
                        <div className={cx("tabular-nums leading-tight sm:whitespace-nowrap sm:text-[16px]", stake.length > 6 ? "text-[12px]" : "text-[14px]", c.bets.length ? "font-bold text-strong" : "text-dim")}>{stake}</div>
                        {view === "heat" && c.bets.length > 0 && <div className="text-[11px] leading-tight tabular-nums text-fg sm:text-[12px]"><span className="block sm:hidden">×{c.bets.length}</span><span className="hidden sm:inline">{players(c.bets.length)}</span><span className="hidden sm:inline"> · </span><span className="block sm:inline">{money(c.usd)}</span></div>}
                        {view === "photos" && c.bets.length > 0 && <Faces bets={c.bets} />}
                      </td>
                    );
                  })}
                  {totals && (
                    <td className={cx("tabular-nums", bars && `${rule} pt-2.5`)}>
                      <div className={cx("font-bold", sum ? "text-strong" : "text-dim")}>{money(sum)}</div>
                      {!bars && <div className="text-[11px] text-muted sm:text-[12px]">{players(n)}</div>}
                    </td>
                  )}
                </tr>
                {bars && <tr aria-hidden><td /><td colSpan={ATD_EDGE_BANDS.length} className="px-2 pb-2.5 pt-1.5"><div className="h-1.5 rounded-full bg-panel-2"><div className="h-full rounded-full bg-pos" style={{ width: `${(sum / topRow) * 100}%` }} /></div></td><td /></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The first few players (two on phones, five on computers), then how many more. */
function Faces({ bets }: { bets: Bet[] }) {
  const more = (n: number, cls: string) => bets.length > n && <span className={cx("ml-1 text-[11px] font-semibold tabular-nums text-muted sm:ml-1.5 sm:text-[12px]", cls)}>+{bets.length - n}</span>;
  return (
    <div className="mt-1 flex items-center justify-center">
      <span className="flex -space-x-1.5">
        {bets.slice(0, 5).map(({ e }, k) => (
          <span key={e.prop.id} className={cx("rounded-full bg-panel p-px", k > 1 && "hidden sm:block")} style={{ boxShadow: `0 0 0 1.5px ${e.team.color}` }}><Headshot name={e.player.name} color={e.team.color} size={26} src={e.player.headshot} /></span>
        ))}
      </span>
      {more(2, "sm:hidden")}{more(5, "hidden sm:inline")}
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { edgeFromProb } from "@/lib/odds";
import type { Sport } from "@/lib/types";
import { useWidth } from "@/lib/useWidth";
import { OddsField } from "../OddsField";
import { cx, edgeTint } from "../ui";
import { SportTitleLogo } from "@/components/shell/nav";
import { IChart, IGrid, IMarkets, IProps, IReceipt } from "../icons";

export type Fmt = "american" | "prob";
/** One line with pushes already removed from over and under. */
export interface PricedLine { line: number; over: number; under: number; push: number }

export const fairOdds = (p: number) => (p <= 0 || p >= 1 ? null : p >= 0.5 ? -Math.round((100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p));
export const fmtAm = (a: number | null) => (a == null ? "—" : a > 0 ? `+${a}` : `${a}`);
export const fmtP = (p: number) => (p <= 0 || p >= 1 ? "—" : `${(p * 100).toFixed(1)}%`);
export const fmtFair = (p: number, fmt: Fmt) => (fmt === "prob" ? fmtP(p) : fmtAm(fairOdds(p)));
export const lineText = (l: number) => (Number.isInteger(l) ? l.toFixed(0) : l.toFixed(1));
/** Lines come in half steps. */
export const parseLine = (s: string) => (s === "" || !Number.isFinite(Number(s)) ? null : Math.round(Number(s) * 2) / 2);

const INPUT = "h-10 w-full rounded-lg border border-line bg-bg px-3 text-[15px] font-semibold tabular-nums text-strong outline-none placeholder:font-normal placeholder:text-dim focus:border-muted";
const BUTTON = "h-9 flex-1 rounded-lg border border-line text-[13px] font-medium text-fg hover:bg-panel-2";
const TH = "sticky top-0 z-10 bg-panel py-2 text-[12px] font-medium text-muted";

export function SimLayout({ sport, sub, inputs, children }: { sport: Sport; sub: React.ReactNode; inputs: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> Simulator</h1>
      <p className="mt-1 text-[14px] text-muted">{sub}</p>
      <div className="mt-5 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section className="self-start rounded-xl bg-panel p-5">{inputs}</section>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </div>
  );
}

export function Seg<T extends string>({ label, value, options, onChange, fill }: { label: string; value: T; options: { key: T; label: string; title?: string; icon?: React.ReactNode }[]; onChange: (v: T) => void; fill?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("flex max-w-full overflow-x-auto rounded-lg bg-bg p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", !fill && "w-fit")}>
      {options.map((o) => (
        <button key={o.key} role="radio" aria-checked={value === o.key} title={o.title} onClick={() => onChange(o.key)}
          className={cx("flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-[13px] font-semibold", fill ? "flex-1" : "sm:px-3", value === o.key ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>{o.icon}{o.label}</button>
      ))}
    </div>
  );
}

export function NumberField({ label, value, onChange, placeholder = "0" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block truncate text-[13px] text-muted">{label}</span>
      <input inputMode="decimal" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))} className={INPUT} />
    </label>
  );
}

export function InputButtons({ onClear, onExample }: { onClear: () => void; onExample: () => void }) {
  return (
    <div className="mt-5 flex gap-2">
      <button onClick={onExample} className={BUTTON}>Example</button>
      <button onClick={onClear} className={cx(BUTTON, "border-transparent text-muted")}>Clear</button>
    </div>
  );
}

export function EmptyResults({ what }: { what: string }) {
  return (
    <div className="rounded-xl bg-panel px-6 py-16 text-center">
      <div className="text-[16px] font-semibold text-strong">Enter {what}</div>
      <p className="mt-1 text-[13.5px] text-muted">Or choose Example to see how it works.</p>
    </div>
  );
}

/** The main answer: a book's line and prices against the simulated fair odds. */
export function PriceCheck({ market, rows, line, setLine, overPx, setOverPx, underPx, setUnderPx, fmt, placeholder }: {
  market: React.ReactNode; rows: PricedLine[]; line: string; setLine: (s: string) => void; overPx: string; setOverPx: (s: string) => void; underPx: string; setUnderPx: (s: string) => void; fmt: Fmt; placeholder: string;
}) {
  const floor = useApp((s) => s.edgePrefs.threshold);
  const L = parseLine(line);
  const row = L == null ? undefined : rows.find((r) => r.line === L);
  const side = (label: string, px: string, setPx: (s: string) => void, p: number | undefined) => {
    const n = Number(px);
    const ok = px !== "" && Number.isFinite(n) && Math.abs(n) >= 100;
    const edge = ok && p != null && p > 0 && p < 1 ? edgeFromProb(n, p) : null;
    return (
      <div className="min-w-0 rounded-lg bg-bg p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[15px] font-semibold text-strong">{label}{L != null && ` ${lineText(L)}`}</span>
          <span className="text-[13px] text-muted">Fair <b className="ml-1 text-[15px] font-semibold tabular-nums text-fg">{p == null ? "—" : fmtFair(p, fmt)}</b></span>
        </div>
        <div className="mt-3 flex items-end gap-4">
          <div className="w-[120px] shrink-0 sm:w-36"><OddsField compact label="Book odds" name={`${label} book odds`} value={px} onChange={setPx} /></div>
          <div className="min-w-0 flex-1 text-right">
            <div className="text-[13px] text-muted">Edge</div>
            <div className={cx("mt-1.5 inline-block rounded-lg text-[22px] font-bold leading-10 sm:text-[24px] tracking-[-0.02em] tabular-nums", edge != null && "px-2", edgeTint(edge, floor))}>
              {edge == null ? "—" : `${edge >= 0 ? "+" : ""}${(edge * 100).toFixed(2)}%`}
            </div>
          </div>
        </div>
      </div>
    );
  };
  return (
    <section className="rounded-xl bg-panel p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {market}
        <div className="flex min-w-0 items-end gap-3 sm:flex-row-reverse">
          <div className="w-28 shrink-0"><NumberField label="Book line" value={line} onChange={setLine} placeholder={placeholder} /></div>
          <p className="max-w-[230px] text-[12.5px] leading-snug text-dim sm:text-right">
            {L == null ? "Type a line, or select one in the table below." : !row ? "That line is outside the simulated range." : row.push > 0 ? `Pushes ${(row.push * 100).toFixed(1)}% of the time. Fair odds leave pushes out.` : ""}
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {side("Over", overPx, setOverPx, row?.over)}
        {side("Under", underPx, setUnderPx, row?.under)}
      </div>
    </section>
  );
}

const VIEW_ICON: Record<string, React.ReactNode> = { lines: <IProps className="h-3.5 w-3.5" />, ranges: <IGrid className="h-3.5 w-3.5" />, graph: <IMarkets className="h-3.5 w-3.5" />, curve: <IChart className="h-3.5 w-3.5" />, summary: <IReceipt className="h-3.5 w-3.5" /> };

export function ResultsCard<T extends string>({ tab, tabs, setTab, fmt, setFmt, children }: { tab: T; tabs: { key: T; label: string }[]; setTab: (t: T) => void; fmt: Fmt; setFmt: (f: Fmt) => void; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-panel p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Seg label="View" value={tab} options={tabs.map((t) => ({ ...t, icon: VIEW_ICON[t.key] }))} onChange={setTab} />
        <Seg label="Show fair odds as" value={fmt} options={[{ key: "american", label: "Odds" }, { key: "prob", label: "Win %" }]} onChange={setFmt} />
      </div>
      {children}
    </section>
  );
}

/** Every line with fair odds. Selecting a row fills in the book line. */
export function LinesTable({ rows, fmt, line, mark, markLabel, onPick }: { rows: PricedLine[]; fmt: Fmt; line: number | null; mark: number | undefined; markLabel: string; onPick: (l: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const focus = line ?? mark;
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${focus}"]`);
    if (el && box.current) box.current.scrollTop = el.offsetTop - box.current.clientHeight / 2;
  }, [focus, rows]);
  return (
    <div ref={box} className="relative max-h-[460px] overflow-auto">
      <table className="w-full table-fixed text-[14px] tabular-nums">
        <thead><tr><th className={cx(TH, "w-[34%] pl-3 text-left")}>Line</th><th className={cx(TH, "text-right")}>Over</th><th className={cx(TH, "text-right")}>Under</th><th className={cx(TH, "pr-3 text-right")}>Push</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const on = r.line === line;
            return (
              <tr key={r.line} data-line={r.line} onClick={() => onPick(r.line)} className={cx("cursor-pointer border-t border-line/60", on ? "bg-panel-2 font-semibold" : "hover:bg-panel-2/60")}>
                <td className="py-1.5 pl-3">
                  <button aria-pressed={on} aria-label={`Use line ${lineText(r.line)}`} className="font-semibold text-strong">{lineText(r.line)}</button>
                  {r.line === mark && <span className="ml-2 text-[12px] font-normal text-muted">{markLabel}</span>}
                </td>
                <td className="text-right text-fg">{fmtFair(r.over, fmt)}</td>
                <td className="text-right text-fg">{fmtFair(r.under, fmt)}</td>
                <td className="pr-3 text-right font-normal text-dim">{r.push > 0.0005 ? `${(r.push * 100).toFixed(1)}%` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Tiles({ items }: { items: [string, string][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
      {items.map(([l, v]) => (
        <div key={l} className="rounded-lg bg-bg p-4">
          <div className="text-[13px] text-muted">{l}</div>
          <div className="mt-1 text-[24px] font-bold tracking-[-0.02em] tabular-nums text-strong">{v}</div>
        </div>
      ))}
    </div>
  );
}

/** How often each total came up. Totals over the line are green, the rest gray. */
export function Distribution({ data: all, line, mean, trim }: { data: { total: number; games: number }[]; line: number | null; mean: number; trim: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<number | null>(null);
  const total = all.reduce((a, h) => a + h.games, 0) || 1;
  let lo = 0, hi = all.length - 1;
  while (lo < hi && all[lo].games / total < trim) lo++;
  while (hi > lo && all[hi].games / total < trim) hi--;
  const data = all.slice(lo, hi + 1);
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => d.games));
  const W = Math.max(w, 200), H = 280, pb = 22;
  const bw = W / data.length;
  const gap = bw > 8 ? 2 : bw > 3 ? 1 : 0;
  const every = Math.max(1, Math.ceil(data.length / (W < 500 ? 7 : 14)));
  const xOf = (v: number) => (v - data[0].total + 0.5) * bw;
  const t = tip != null ? data[tip] : undefined;
  return (
    <div ref={ref} className="relative">
      <svg width={W} height={H} className="block" role="img" aria-label="How often each total came up" onMouseLeave={() => setTip(null)}>
        {data.map((d, i) => {
          const h = ((H - pb - 8) * d.games) / max;
          return <rect key={d.total} x={i * bw + gap / 2} y={H - pb - h} width={Math.max(1, bw - gap)} height={h} onMouseEnter={() => setTip(i)}
            style={{ fill: line != null && d.total > line ? "var(--color-pos)" : "var(--color-muted)", opacity: tip === i ? 1 : line != null && d.total > line ? 0.85 : 0.5 }} />;
        })}
        {data.map((d, i) => i % every === 0 && <text key={d.total} x={Math.max(10, i * bw + bw / 2)} y={H - 6} textAnchor="middle" fontSize={11} style={{ fill: "var(--color-muted)" }}>{d.total}</text>)}
        {line != null && line >= data[0].total - 0.5 && line <= data[data.length - 1].total + 0.5 && (
          <line x1={xOf(line)} x2={xOf(line)} y1={0} y2={H - pb} strokeDasharray="4 3" strokeWidth={2} style={{ stroke: "var(--color-strong)" }} />
        )}
        <line x1={xOf(mean)} x2={xOf(mean)} y1={0} y2={H - pb} strokeWidth={1.5} style={{ stroke: "var(--color-warn)" }} />
      </svg>
      {t && <div className="pointer-events-none absolute top-1 rounded-md border border-line bg-panel-2 px-2 py-1 text-[12px] tabular-nums text-fg" style={{ left: Math.min(W - 170, Math.max(0, xOf(t.total) - 60)) }}>{t.total}: {t.games.toLocaleString()} games ({((t.games / total) * 100).toFixed(1)}%)</div>}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-muted">
        <span><span className="mr-1.5 inline-block h-0.5 w-3 bg-warn align-middle" />Average {mean.toFixed(2)}</span>
        {line != null ? <span>Dashed line is {lineText(line)}. Green is over.</span> : <span>Enter a book line to split over and under.</span>}
      </div>
    </div>
  );
}

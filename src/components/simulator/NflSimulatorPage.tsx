"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  simulate, yardLines, countLines, noPush, rangeTable, summary, histogram, nflSeed, statConfig,
  NFL_POSITIONS, NFL_POSITION_STATS, SIM_CONFIG, type NflPosition, type NflStat, type LineRow,
} from "@/lib/nflSim/engine";
import { edgeFromProb } from "@/lib/odds";
import { useWidth } from "@/lib/useWidth";
import { cx } from "../ui";

type Tab = "table" | "graph" | "summary";
type Fmt = "american" | "prob";
type View = "yards" | "count";

const fair = (p: number) => (p <= 0 || p >= 1 ? null : p >= 0.5 ? -Math.round((100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p));
const fmtAm = (a: number | null) => (a == null ? "—" : a > 0 ? `+${a}` : `${a}`);
const fmtP = (p: number) => (p <= 0 || p >= 1 ? "—" : `${(p * 100).toFixed(1)}%`);
const lineText = (l: number) => (Number.isInteger(l) ? l.toFixed(0) : l.toFixed(1));
const num = (s: string) => { const v = Number(s); return s !== "" && Number.isFinite(v) && v > 0 ? v : null; };

export default function NflSimulatorPage({ sportSwitch }: { sportSwitch: React.ReactNode }) {
  const q = useSearchParams();
  const router = useRouter();
  const [pos, setPos] = useState<NflPosition>(() => (NFL_POSITIONS.includes(q.get("pos") as NflPosition) ? (q.get("pos") as NflPosition) : "QB"));
  const [stat, setStat] = useState<NflStat>(() => {
    const s = q.get("stat") as NflStat;
    const p = (NFL_POSITIONS.includes(q.get("pos") as NflPosition) ? q.get("pos") : "QB") as NflPosition;
    return NFL_POSITION_STATS[p].includes(s) ? s : NFL_POSITION_STATS[p][0];
  });
  const [count, setCount] = useState(q.get("count") ?? "");
  const [yards, setYards] = useState(q.get("yards") ?? "");
  const [view, setView] = useState<View>(q.get("view") === "count" ? "count" : "yards");
  const [tab, setTab] = useState<Tab>("table");
  const [tableMode, setTableMode] = useState<"lines" | "ranges">("lines");
  const [graphMode, setGraphMode] = useState<"dist" | "curve">("dist");
  const [fmt, setFmt] = useState<Fmt>("american");
  const [line, setLine] = useState(q.get("line") ?? "");
  const [overPx, setOverPx] = useState(q.get("over") ?? "");
  const [underPx, setUnderPx] = useState(q.get("under") ?? "");
  const [help, setHelp] = useState(false);
  const player = q.get("name");
  const cfg = statConfig(pos, stat);

  const c = num(count), y = num(yards);
  const valid = c != null && y != null && y / c <= 60;
  const res = useMemo(() => {
    if (!valid) return null;
    return simulate({ position: pos, stat, projCount: c!, projYards: y!, seed: nflSeed(`${pos}|${stat}|${c}|${y}`) });
  }, [pos, stat, c, y, valid]);

  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams({ sport: "NFL", pos, stat });
      if (count) p.set("count", count);
      if (yards) p.set("yards", yards);
      if (view !== "yards") p.set("view", view);
      if (line) p.set("line", line);
      if (overPx) p.set("over", overPx);
      if (underPx) p.set("under", underPx);
      if (player) p.set("name", player);
      router.replace(`/simulator?${p.toString()}`, { scroll: false });
    }, 300);
    return () => clearTimeout(t);
  }, [pos, stat, count, yards, view, line, overPx, underPx, player, router]);

  const lines = useMemo(() => (res ? (view === "yards" ? yardLines(res) : countLines(res)) : []), [res, view]);
  const sum = useMemo(() => (res ? summary(res) : null), [res]);
  const countMean = c ?? 0;
  const median = view === "yards" ? sum?.median ?? 0 : (() => { let acc = 0; const pmf = res?.countPmf ?? new Float64Array(); for (let k = 0; k < pmf.length; k++) { acc += pmf[k]; if (acc >= 0.5) return k; } return 0; })();
  const unit = view === "yards" ? cfg.yardsLabel : cfg.countLabel;

  const choosePos = (p: NflPosition) => { setPos(p); setStat(NFL_POSITION_STATS[p][0]); };

  return (
    <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[320px_1fr]">
      <div className="flex items-center gap-3 lg:col-span-2">
        <h1 className="page-title text-xl font-bold">NFL props simulator</h1>
        {sportSwitch}
      </div>

      {/* ---------- inputs ---------- */}
      <section className="self-start rounded-xl border border-line bg-panel p-4">
        {player && <div className="mb-3 text-[15px] font-semibold text-strong">{player}</div>}
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Position</div>
        <div className="mb-3 grid grid-cols-4 gap-1 rounded-lg border border-line bg-panel-2/60 p-0.5" role="radiogroup" aria-label="Position">
          {NFL_POSITIONS.map((p) => (
            <button key={p} role="radio" aria-checked={pos === p} onClick={() => choosePos(p)}
              className={cx("h-8 rounded-md text-[13px] font-semibold", pos === p ? "bg-pos text-on-accent" : "text-muted hover:text-fg")}>{p}</button>
          ))}
        </div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Stat</div>
        <select value={stat} onChange={(e) => setStat(e.target.value as NflStat)} className="mb-3 h-9 w-full rounded-md border border-line bg-panel-2 px-2 text-[14px] font-semibold text-fg">
          {NFL_POSITION_STATS[pos].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <form onSubmit={(e) => e.preventDefault()} className="space-y-1.5">
          {([[`Projected ${cfg.countLabel}`, count, setCount], [`Projected ${cfg.yardsLabel}`, yards, setYards]] as [string, string, (s: string) => void][]).map(([l, v, set]) => (
            <label key={l} className="flex items-center justify-between gap-3">
              <span className="text-[13px]">{l}</span>
              <input inputMode="decimal" value={v} placeholder="0" onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))}
                className="h-8 w-24 rounded-md border border-line bg-panel-2 px-2 text-right tabular-nums outline-none focus:border-pos" />
            </label>
          ))}
        </form>
        {c != null && y != null && y / c > 60 && <p className="mt-2 text-[12px] text-warn">Yards per {cfg.countLabel.toLowerCase().replace(/s$/, "")} can&apos;t be more than 60.</p>}
        <div className="mt-4 flex gap-2">
          <button onClick={() => { setCount(""); setYards(""); }} className="h-8 flex-1 rounded-md border border-line text-[13px] text-muted hover:text-fg">Clear</button>
          <button onClick={() => { const ex: Record<string, [string, string]> = { "QB:Passing": ["22.5", "255"], "WR:Receiving": ["4.1", "59.6"], "TE:Receiving": ["4.5", "45"], "RB:Rushing": ["16", "70"], "RB:Receiving": ["3", "22"] }; const [a, b] = ex[`${pos}:${stat}`]; setCount(a); setYards(b); }}
            className="h-8 flex-1 rounded-md border border-line text-[13px] text-muted hover:text-fg">Example</button>
        </div>
        {res && <p className="mt-3 text-[11px] text-dim">{SIM_CONFIG.iterations.toLocaleString()} simulated games · {res.meta.ms.toFixed(0)} ms · updates as you type</p>}
        <button onClick={() => setHelp((h) => !h)} className="mt-2 text-[12px] font-semibold text-pos hover:underline">{help ? "Hide" : "How it works"}</button>
        {help && (
          <div className="mt-2 space-y-2 text-[12px] leading-relaxed text-muted">
            <p>Each of 10,000 games draws a {cfg.countLabel.toLowerCase()} count around your projection, then a yardage value for every one of them. More catches means more yards, as in real games.</p>
            <p>Yards are right-skewed: a few long plays pull the <b>mean</b> (your projection) above the <b>median</b>. Books set lines near the median, so that gap is where edges show up.</p>
            <p>Enter a book line and prices under the results to get fair odds and the edge on each side.</p>
          </div>
        )}
      </section>

      {/* ---------- results ---------- */}
      <section className="min-w-0 rounded-xl border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex rounded-lg border border-line bg-panel-2/60 p-0.5 text-[13px]">
            {(["table", "graph", "summary"] as Tab[]).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cx("h-8 rounded-md px-3 capitalize", tab === t ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{t}</button>
            ))}
          </div>
          <div className="flex rounded-lg border border-line bg-panel-2/60 p-0.5 text-[13px]">
            {([["yards", "Yards"], ["count", cfg.countLabel]] as [View, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setView(k)} className={cx("h-8 rounded-md px-3", view === k ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{l}</button>
            ))}
          </div>
          <div className="ml-auto flex rounded-lg border border-line bg-panel-2/60 p-0.5 text-[13px]">
            {([["american", "American"], ["prob", "Probability"]] as [Fmt, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setFmt(k)} className={cx("h-8 rounded-md px-3", fmt === k ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{l}</button>
            ))}
          </div>
        </div>

        {!res || !sum ? (
          <div className="p-10 text-center text-muted">Enter your simulation options (or click <b>Example</b>).</div>
        ) : (
          <div className="p-3">
            <PriceCheck lines={lines} line={line} setLine={setLine} overPx={overPx} setOverPx={setOverPx} underPx={underPx} setUnderPx={setUnderPx} fmt={fmt} placeholder={lineText(Math.floor(median) + 0.5)} />
            {tab === "table" && (
              <>
                {view === "yards" && (
                  <div className="mb-2 flex w-fit rounded-lg border border-line bg-panel-2/60 p-0.5 text-[12px]">
                    {([["lines", "Total yards"], ["ranges", "Yard ranges"]] as ["lines" | "ranges", string][]).map(([k, l]) => (
                      <button key={k} onClick={() => setTableMode(k)} className={cx("h-7 rounded-md px-3", tableMode === k ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{l}</button>
                    ))}
                  </div>
                )}
                {view === "yards" && tableMode === "ranges"
                  ? <Ranges rows={rangeTable(res)} />
                  : <LinesTable rows={lines} fmt={fmt} median={median} line={line === "" ? null : Number(line)} onPick={(l) => setLine(lineText(l))} />}
              </>
            )}
            {tab === "graph" && (
              <>
                <div className="mb-2 flex w-fit rounded-lg border border-line bg-panel-2/60 p-0.5 text-[12px]">
                  {([["dist", "Distribution"], ["curve", "Over/Under"]] as ["dist" | "curve", string][]).map(([k, l]) => (
                    <button key={k} onClick={() => setGraphMode(k)} className={cx("h-7 rounded-md px-3", graphMode === k ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{l}</button>
                  ))}
                </div>
                {graphMode === "dist"
                  ? <Distribution data={view === "yards" ? histogram(res) : Array.from(res.countPmf, (p, k) => ({ total: k, games: Math.round(p * SIM_CONFIG.iterations) }))} line={line === "" ? null : Number(line)} mean={view === "yards" ? sum.mean : countMean} />
                  : <Curve rows={lines} fmt={fmt} line={line === "" ? null : Number(line)} />}
              </>
            )}
            {tab === "summary" && (
              <div className="overflow-hidden rounded-lg border border-line">
                <table className="w-full text-[14px] tabular-nums">
                  <tbody>
                    {view === "yards" ? (
                      <>
                        <tr className="border-b border-line/60"><td className="px-4 py-2">{sum.milestone}+ {cfg.yardsLabel}</td><td className="px-4 text-right font-bold text-strong">{fmt === "prob" ? fmtP(sum.pMilestone) : fmtAm(fair(sum.pMilestone))}</td></tr>
                        <tr className="border-b border-line/60"><td className="px-4 py-2">Mean Yards</td><td className="px-4 text-right font-bold text-strong">{sum.mean.toFixed(4)}</td></tr>
                        <tr className="border-b border-line/60"><td className="px-4 py-2">Median Yards</td><td className="px-4 text-right font-bold text-strong">{sum.median}</td></tr>
                        <tr><td className="px-4 py-2 text-muted">Std dev</td><td className="px-4 text-right text-muted">{sum.sd.toFixed(1)}</td></tr>
                      </>
                    ) : (
                      <>
                        <tr className="border-b border-line/60"><td className="px-4 py-2">Mean {cfg.countLabel}</td><td className="px-4 text-right font-bold text-strong">{countMean.toFixed(2)}</td></tr>
                        <tr><td className="px-4 py-2">Median {cfg.countLabel}</td><td className="px-4 text-right font-bold text-strong">{median}</td></tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-[11px] text-dim">{unit}: whole-number lines show odds with pushes removed.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function PriceCheck({ lines, line, setLine, overPx, setOverPx, underPx, setUnderPx, fmt, placeholder }: {
  lines: LineRow[]; line: string; setLine: (s: string) => void; overPx: string; setOverPx: (s: string) => void; underPx: string; setUnderPx: (s: string) => void; fmt: Fmt; placeholder: string;
}) {
  const L = line === "" ? null : Math.round(Number(line) * 2) / 2;
  const row = L != null ? lines.find((r) => r.line === L) : undefined;
  const np = row ? noPush(row) : undefined;
  const side = (label: string, px: string, setPx: (s: string) => void, p: number | undefined, tone: string) => {
    const n = Number(px);
    const ok = px !== "" && Number.isFinite(n) && Math.abs(n) >= 100;
    const edge = ok && p != null && p > 0 && p < 1 ? edgeFromProb(n, p) : null;
    return (
      <div className="flex items-center gap-2">
        <span className={cx("w-12 text-[12px] font-semibold uppercase", tone)}>{label}</span>
        <span className="w-16 text-right text-[13px] tabular-nums text-muted">{p == null ? "" : fmt === "prob" ? fmtP(p) : fmtAm(fair(p))}</span>
        <input value={px} onChange={(e) => setPx(e.target.value.replace(/[^0-9+-]/g, ""))} placeholder="Book" aria-label={`${label} book price`}
          className="h-8 w-20 rounded-md border border-line bg-panel-2 px-2 text-right tabular-nums outline-none focus:border-pos" />
        <span className={cx("w-20 text-right text-[13px] font-semibold tabular-nums", edge == null ? "text-dim" : edge >= 0 ? "text-pos" : "text-neg")}>
          {edge == null ? "—" : `${edge >= 0 ? "+" : ""}${(edge * 100).toFixed(2)}%`}
        </span>
      </div>
    );
  };
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-line bg-panel-2/40 p-3">
      <label className="flex items-center gap-2">
        <span className="text-[12px] font-semibold uppercase text-muted">Book line</span>
        <input value={line} onChange={(e) => setLine(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={placeholder}
          className="h-8 w-20 rounded-md border border-line bg-panel-2 px-2 text-right tabular-nums outline-none focus:border-pos" />
      </label>
      <div className="space-y-1">
        <div className="flex gap-2 text-[11px] uppercase text-dim"><span className="w-12" /><span className="w-16 text-right">Fair</span><span className="w-20 text-right">Book</span><span className="w-20 text-right">Edge</span></div>
        {side("Over", overPx, setOverPx, np?.over, "text-pos")}
        {side("Under", underPx, setUnderPx, np?.under, "text-neg")}
      </div>
      {row && row.pPush > 0 && <span className="text-[12px] text-warn">Push {(row.pPush * 100).toFixed(1)}% (removed)</span>}
    </div>
  );
}

function LinesTable({ rows, fmt, median, line, onPick }: { rows: LineRow[]; fmt: Fmt; median: number; line: number | null; onPick: (l: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = rows.filter((r) => r.pOver > 0.001 && r.pUnder < 0.999 || r.line <= median);
  const fifty = shown.reduce((b, r) => (Math.abs(noPush(r).over - 0.5) < Math.abs(noPush(b).over - 0.5) ? r : b), shown[0]);
  const focus = line != null && Number.isFinite(line) ? Math.round(line * 2) / 2 : fifty?.line;
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${focus}"]`);
    if (el && box.current) box.current.scrollTop = el.offsetTop - box.current.clientHeight / 2;
  }, [focus, rows]);
  const cell = (p: number) => (fmt === "prob" ? fmtP(p) : fmtAm(fair(p)));
  return (
    <div ref={box} className="relative max-h-[420px] overflow-auto rounded-lg border border-line">
      <table className="w-full text-[14px] tabular-nums">
        <thead className="sticky top-0 z-10 bg-panel-2 text-[11px] uppercase tracking-wide text-muted">
          <tr><th className="px-4 py-2 text-left">Total</th><th className="px-4 text-right">Over</th><th className="px-4 text-right">Under</th><th className="px-4 text-right">Push</th></tr>
        </thead>
        <tbody>
          {shown.map((r) => {
            const np = noPush(r);
            const isFifty = r.line === fifty?.line, isFocus = r.line === focus;
            return (
              <tr key={r.line} data-line={r.line} onClick={() => onPick(r.line)}
                className={cx("cursor-pointer border-t border-line/60 hover:bg-panel-2/60", isFocus && "bg-pos/10", isFifty && !isFocus && "bg-panel-2/60")}>
                <td className="px-4 py-1.5 font-semibold">{lineText(r.line)}{isFifty && <span className="ml-2 text-[11px] font-normal text-muted">≈ 50/50</span>}</td>
                <td className="px-4 text-right text-pos">{cell(np.over)}</td>
                <td className="px-4 text-right text-neg">{cell(np.under)}</td>
                <td className="px-4 text-right text-dim">{r.pPush > 0.0005 ? `${(r.pPush * 100).toFixed(1)}%` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Ranges({ rows }: { rows: { label: string; p: number }[] }) {
  const max = Math.max(...rows.map((r) => r.p));
  return (
    <div className="max-h-[420px] overflow-auto rounded-lg border border-line">
      <table className="w-full text-[14px] tabular-nums">
        <thead className="sticky top-0 bg-panel-2 text-[11px] uppercase tracking-wide text-muted"><tr><th className="px-4 py-2 text-left">Yards between</th><th className="px-4 text-right">Probability within</th><th className="w-1/3 px-4" /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-line/60">
              <td className="px-4 py-1.5 font-semibold">{r.label}</td>
              <td className="px-4 text-right">{(r.p * 100).toFixed(1)}%</td>
              <td className="px-4"><div className="h-2 rounded-full bg-pos/70" style={{ width: `${max ? (r.p / max) * 100 : 0}%` }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Distribution({ data: all, line, mean }: { data: { total: number; games: number }[]; line: number | null; mean: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const total = all.reduce((a, h) => a + h.games, 0) || 1;
  let lo = 0, hi = all.length - 1;
  while (lo < hi && all[lo].games / total < 0.0005) lo++;
  while (hi > lo && all[hi].games / total < 0.0005) hi--;
  const data = all.slice(lo, hi + 1);
  const [tip, setTip] = useState<number | null>(null);
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => d.games));
  const W = Math.max(w, 200), H = 260, pb = 22;
  const bw = W / data.length;
  const every = Math.max(1, Math.ceil(data.length / 14));
  const xOf = (v: number) => (v - data[0].total + 0.5) * bw;
  const t = tip != null ? data[tip] : null;
  return (
    <div ref={ref} className="relative">
      <svg width={W} height={H} className="block" onMouseLeave={() => setTip(null)}>
        {data.map((d, i) => {
          const h = ((H - pb - 8) * d.games) / max;
          const over = line != null && d.total > line, under = line != null && d.total < line;
          return <rect key={d.total} x={i * bw + (bw > 3 ? 0.5 : 0)} y={H - pb - h} width={Math.max(1, bw - (bw > 3 ? 1 : 0))} height={h} onMouseEnter={() => setTip(i)}
            style={{ fill: over ? "var(--color-up)" : under ? "var(--color-down)" : "var(--color-muted)", opacity: tip === i ? 1 : line == null ? 0.6 : 0.8 }} />;
        })}
        {data.map((d, i) => i % every === 0 && <text key={d.total} x={i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize={11} style={{ fill: "var(--color-muted)" }}>{d.total}</text>)}
        {line != null && line >= data[0].total - 0.5 && line <= data[data.length - 1].total + 0.5 && (
          <line x1={xOf(line)} x2={xOf(line)} y1={0} y2={H - pb} strokeDasharray="4 3" strokeWidth={2} style={{ stroke: "var(--color-strong)" }} />
        )}
        <line x1={xOf(mean)} x2={xOf(mean)} y1={0} y2={H - pb} strokeWidth={1} style={{ stroke: "var(--color-warn, #eab308)" }} />
      </svg>
      {t && <div className="pointer-events-none absolute top-1 rounded-md border border-line bg-panel px-2 py-1 text-[12px] tabular-nums" style={{ left: Math.min(W - 140, Math.max(0, xOf(t.total) - 60)) }}>{t.total}: {t.games.toLocaleString()} games ({((t.games / total) * 100).toFixed(1)}%)</div>}
      <div className="mt-2 flex flex-wrap gap-x-5 text-[12px] text-muted">
        <span><span className="mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: "var(--color-warn, #eab308)" }} />Mean {mean.toFixed(2)}</span>
        <span>Games out of 10,000</span>
        {line != null ? <span>Dashed line: {lineText(line)} · green = over, red = under</span> : <span>Enter a book line above to split over / under</span>}
      </div>
    </div>
  );
}

function Curve({ rows, fmt, line }: { rows: LineRow[]; fmt: Fmt; line: number | null }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const pts = rows.filter((r) => r.pOver > 0.002 && r.pUnder < 0.998);
  const [tip, setTip] = useState<number | null>(null);
  if (pts.length < 2) return null;
  const W = Math.max(w, 200), H = 260, pl = 36, pb = 22;
  const x0 = pts[0].line, x1 = pts[pts.length - 1].line;
  const X = (v: number) => pl + ((v - x0) / (x1 - x0 || 1)) * (W - pl - 8);
  const Y = (p: number) => 8 + (1 - p) * (H - pb - 8);
  const d = pts.map((r, i) => `${i ? "L" : "M"}${X(r.line).toFixed(1)},${Y(noPush(r).over).toFixed(1)}`).join("");
  const t = tip != null ? pts[tip] : null;
  return (
    <div ref={ref} className="relative">
      <svg width={W} height={H} className="block"
        onMouseMove={(e) => { const rx = e.clientX - e.currentTarget.getBoundingClientRect().left; let bi = 0; pts.forEach((r, i) => { if (Math.abs(X(r.line) - rx) < Math.abs(X(pts[bi].line) - rx)) bi = i; }); setTip(bi); }}
        onMouseLeave={() => setTip(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((g) => (
          <g key={g}><line x1={pl} x2={W - 8} y1={Y(g)} y2={Y(g)} style={{ stroke: "var(--color-line)" }} /><text x={pl - 6} y={Y(g) + 4} textAnchor="end" fontSize={11} style={{ fill: "var(--color-muted)" }}>{g * 100}%</text></g>
        ))}
        <path d={d} fill="none" strokeWidth={2} style={{ stroke: "var(--color-pos)" }} />
        {line != null && line >= x0 && line <= x1 && <line x1={X(line)} x2={X(line)} y1={8} y2={H - pb} strokeDasharray="4 3" style={{ stroke: "var(--color-strong)" }} />}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => { const v = x0 + f * (x1 - x0); return <text key={f} x={X(v)} y={H - 6} textAnchor="middle" fontSize={11} style={{ fill: "var(--color-muted)" }}>{Math.round(v)}</text>; })}
        {t && <circle cx={X(t.line)} cy={Y(noPush(t).over)} r={4} style={{ fill: "var(--color-pos)" }} />}
      </svg>
      {t && <div className="pointer-events-none absolute top-1 rounded-md border border-line bg-panel px-2 py-1 text-[12px] tabular-nums" style={{ left: Math.min(W - 170, Math.max(0, X(t.line) - 80)) }}>Over {lineText(t.line)}: {fmtP(noPush(t).over)} · {fmtAm(fair(noPush(t).over))}{fmt === "prob" ? "" : ""}</div>}
      <div className="mt-2 text-[12px] text-muted">Chance of going over each line</div>
    </div>
  );
}

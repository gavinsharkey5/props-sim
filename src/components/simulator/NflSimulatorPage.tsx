"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  simulate, yardLines, countLines, noPush, rangeTable, summary, histogram, nflSeed, statConfig,
  NFL_POSITIONS, NFL_POSITION_STATS, SIM_CONFIG, type NflPosition, type NflStat,
} from "@/lib/nflSim/engine";
import { useApp } from "@/store/app";
import { useWidth } from "@/lib/useWidth";
import {
  Distribution, EmptyResults, InputButtons, LinesTable, NumberField, PriceCheck, ResultsCard, Seg, SimLayout, Tiles,
  fairOdds, fmtAm, fmtFair, fmtP, lineText, parseLine, type Fmt, type PricedLine,
} from "./parts";

type Tab = "lines" | "ranges" | "graph" | "curve" | "summary";
type View = "yards" | "count";

const num = (s: string) => { const v = Number(s); return s !== "" && Number.isFinite(v) && v > 0 ? v : null; };
const EXAMPLES: Record<string, [string, string]> = { "QB:Passing": ["22.5", "255"], "WR:Receiving": ["4.1", "59.6"], "TE:Receiving": ["4.5", "45"], "RB:Rushing": ["16", "70"], "RB:Receiving": ["3", "22"] };

export default function NflSimulatorPage() {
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
  const [tab, setTab] = useState<Tab>("lines");
  const [fmt, setFmt] = useState<Fmt>("american");
  const [line, setLine] = useState(q.get("line") ?? "");
  const [overPx, setOverPx] = useState(q.get("over") ?? "");
  const [underPx, setUnderPx] = useState(q.get("under") ?? "");
  const college = useApp((s) => s.sport) === "CFB";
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

  const lines = useMemo<PricedLine[]>(() => (res ? (view === "yards" ? yardLines(res) : countLines(res)) : []).map((r) => {
    const np = noPush(r);
    return { line: r.line, over: np.over, under: np.under, push: r.pPush };
  }), [res, view]);
  const sum = useMemo(() => (res ? summary(res) : null), [res]);
  const countMean = c ?? 0;
  const median = view === "yards" ? sum?.median ?? 0 : (() => { let acc = 0; const pmf = res?.countPmf ?? new Float64Array(); for (let k = 0; k < pmf.length; k++) { acc += pmf[k]; if (acc >= 0.5) return k; } return 0; })();
  // leave out the far tail, where nothing happens
  const shown = useMemo(() => lines.filter((r) => (r.over > 0.001 && r.under < 0.999) || r.line <= median), [lines, median]);
  const even = shown.length ? shown.reduce((b, r) => (Math.abs(r.over - 0.5) < Math.abs(b.over - 0.5) ? r : b)).line : undefined;
  const L = parseLine(line);
  const what = `${pos} ${stat.toLowerCase()}`;
  const tabs: { key: Tab; label: string }[] = [
    { key: "lines", label: "Lines" }, ...(view === "yards" ? [{ key: "ranges" as Tab, label: "Ranges" }] : []),
    { key: "graph", label: "Graph" }, { key: "curve", label: "Curve" }, { key: "summary", label: "Summary" },
  ];
  const current: Tab = tab === "ranges" && view !== "yards" ? "lines" : tab;

  const choosePos = (p: NflPosition) => { setPos(p); setStat(NFL_POSITION_STATS[p][0]); };

  return (
    <SimLayout sport={college ? "CFB" : "NFL"}
      sub={<>{player && <><b className="font-semibold text-fg">{player}</b> · </>}{what} · {SIM_CONFIG.iterations.toLocaleString()} sims{college && " · NFL model"}</>}
      inputs={
        <>
          <Seg fill label="Position" value={pos} options={NFL_POSITIONS.map((p) => ({ key: p, label: p }))} onChange={choosePos} />
          {NFL_POSITION_STATS[pos].length > 1 && (
            <div className="mt-3"><Seg fill label="Stat" value={stat} options={NFL_POSITION_STATS[pos].map((s) => ({ key: s, label: s }))} onChange={setStat} /></div>
          )}
          <h2 className="mb-3 mt-5 text-[15px] font-semibold text-strong">Your Projection</h2>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label={cfg.countLabel} value={count} onChange={setCount} />
            <NumberField label={cfg.yardsLabel} value={yards} onChange={setYards} />
          </div>
          {c != null && y != null && y / c > 60 && <p className="mt-2 text-[12.5px] text-warn">Yards per {cfg.countLabel.toLowerCase().replace(/s$/, "")} can&apos;t be more than 60.</p>}
          <InputButtons onClear={() => { setCount(""); setYards(""); }} onExample={() => { const [a, b] = EXAMPLES[`${pos}:${stat}`]; setCount(a); setYards(b); }} />
          <details className="mt-4 text-[13px] text-muted">
            <summary className="cursor-pointer font-medium hover:text-fg">How It Works</summary>
            <div className="mt-2 space-y-2 leading-relaxed">
              <p>Each game draws a {cfg.countLabel.toLowerCase()} count around your projection, then a yardage value for every one of them. More {cfg.countLabel.toLowerCase()} means more yards, as in real games.</p>
              <p>A few long plays pull the average (your projection) above the median. Books set lines near the median, so that gap is where edges show up.</p>
            </div>
          </details>
        </>
      }
    >
      {!res || !sum ? <EmptyResults what={`projected ${cfg.countLabel.toLowerCase()} and ${cfg.yardsLabel.toLowerCase()}`} /> : (
        <>
          <PriceCheck
            market={<Seg label="Market" value={view} options={[{ key: "yards", label: cfg.yardsLabel }, { key: "count", label: cfg.countLabel }]} onChange={setView} />}
            rows={lines} line={line} setLine={setLine} overPx={overPx} setOverPx={setOverPx} underPx={underPx} setUnderPx={setUnderPx} fmt={fmt} placeholder={lineText(Math.floor(median) + 0.5)}
          />
          <ResultsCard tab={current} tabs={tabs} setTab={setTab} fmt={fmt} setFmt={setFmt}>
            {current === "lines" && <LinesTable rows={shown} fmt={fmt} line={L} mark={even} markLabel="about 50/50" onPick={(l) => setLine(lineText(l))} />}
            {current === "ranges" && <Ranges rows={rangeTable(res)} />}
            {current === "graph" && <Distribution trim={0.0005} data={view === "yards" ? histogram(res) : Array.from(res.countPmf, (p, k) => ({ total: k, games: Math.round(p * SIM_CONFIG.iterations) }))} line={L} mean={view === "yards" ? sum.mean : countMean} />}
            {current === "curve" && <Curve rows={lines} line={L} />}
            {current === "summary" && <Tiles items={view === "yards"
              ? [["Average", sum.mean.toFixed(2)], ["Median", String(sum.median)], ["Std dev", sum.sd.toFixed(1)], [`${sum.milestone}+ yards`, fmtFair(sum.pMilestone, fmt)]]
              : [["Average", countMean.toFixed(2)], ["Median", String(median)]]} />}
          </ResultsCard>
        </>
      )}
    </SimLayout>
  );
}

function Ranges({ rows }: { rows: { label: string; p: number }[] }) {
  const max = Math.max(...rows.map((r) => r.p));
  const th = "sticky top-0 bg-panel py-2 text-[12px] font-medium text-muted";
  return (
    <div className="max-h-[460px] overflow-auto">
      <table className="w-full text-[14px] tabular-nums">
        <thead><tr><th className={`${th} pl-3 text-left`}>Yards</th><th className={`${th} text-right`}>Chance</th><th className={`${th} w-1/2`} /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-line/60">
              <td className="py-1.5 pl-3 font-semibold text-strong">{r.label}</td>
              <td className="text-right">{(r.p * 100).toFixed(1)}%</td>
              <td className="px-4"><div className="h-2 rounded-full bg-muted/60" style={{ width: `${max ? (r.p / max) * 100 : 0}%` }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Curve({ rows, line }: { rows: PricedLine[]; line: number | null }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const pts = rows.filter((r) => r.over * (1 - r.push) > 0.002 && r.under * (1 - r.push) < 0.998);
  const [tip, setTip] = useState<number | null>(null);
  if (pts.length < 2) return null;
  const W = Math.max(w, 200), H = 280, pl = 36, pb = 22;
  const x0 = pts[0].line, x1 = pts[pts.length - 1].line;
  const X = (v: number) => pl + ((v - x0) / (x1 - x0 || 1)) * (W - pl - 8);
  const Y = (p: number) => 8 + (1 - p) * (H - pb - 8);
  const d = pts.map((r, i) => `${i ? "L" : "M"}${X(r.line).toFixed(1)},${Y(r.over).toFixed(1)}`).join("");
  const t = tip != null ? pts[tip] : null;
  return (
    <div ref={ref} className="relative">
      <svg width={W} height={H} className="block"
        onMouseMove={(e) => { const rx = e.clientX - e.currentTarget.getBoundingClientRect().left; let bi = 0; pts.forEach((r, i) => { if (Math.abs(X(r.line) - rx) < Math.abs(X(pts[bi].line) - rx)) bi = i; }); setTip(bi); }}
        onMouseLeave={() => setTip(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((g) => (
          <g key={g}><line x1={pl} x2={W - 8} y1={Y(g)} y2={Y(g)} style={{ stroke: "var(--color-line)" }} /><text x={pl - 6} y={Y(g) + 4} textAnchor="end" fontSize={11} style={{ fill: "var(--color-muted)" }}>{g * 100}%</text></g>
        ))}
        <path d={d} fill="none" strokeWidth={2} style={{ stroke: "var(--color-strong)" }} />
        {line != null && line >= x0 && line <= x1 && <line x1={X(line)} x2={X(line)} y1={8} y2={H - pb} strokeDasharray="4 3" style={{ stroke: "var(--color-strong)" }} />}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => { const v = x0 + f * (x1 - x0); return <text key={f} x={X(v)} y={H - 6} textAnchor="middle" fontSize={11} style={{ fill: "var(--color-muted)" }}>{Math.round(v)}</text>; })}
        {t && <circle cx={X(t.line)} cy={Y(t.over)} r={4} style={{ fill: "var(--color-strong)" }} />}
      </svg>
      {t && <div className="pointer-events-none absolute top-1 rounded-md border border-line bg-panel-2 px-2 py-1 text-[12px] tabular-nums" style={{ left: Math.min(W - 170, Math.max(0, X(t.line) - 80)) }}>Over {lineText(t.line)}: {fmtP(t.over)} · {fmtAm(fairOdds(t.over))}</div>}
      <div className="mt-3 text-[12.5px] text-muted">Chance of going over each line</div>
    </div>
  );
}

"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { simulateNbaPlayer, ladderAt, fairAmerican, seedFor, simKey, NBA_MARKETS, type NbaMarket, type MarketResult } from "@/lib/nbaSim/engine";
import { NBA_POSITIONS, NBA_STATS, type NbaPosition, type NbaStat } from "@/lib/nbaSim/params";
import { edgeFromProb } from "@/lib/odds";
import { useWidth } from "@/lib/useWidth";
import { cx } from "../ui";

const STAT_LABEL: Record<NbaStat, string> = { pts: "Points", reb: "Rebounds", ast: "Assists", blk: "Blocks", stl: "Steals", tov: "Turnovers", fg3m: "3-Pointers Made" };
const POS_LABEL: Record<NbaPosition, string> = { G: "Guard", GF: "Guard / Forward", F: "Forward", FC: "Forward / Center", C: "Center" };
const EMPTY: Record<NbaStat, string> = { pts: "", reb: "", ast: "", blk: "", stl: "", tov: "", fg3m: "" };

type Tab = "table" | "graph" | "summary";
type Fmt = "american" | "prob";

const fmtAm = (a: number | null) => (a == null ? "—" : a > 0 ? `+${a}` : `${a}`);
const fmtP = (p: number) => (p <= 0 || p >= 1 ? "—" : `${(p * 100).toFixed(1)}%`);
const lineText = (l: number) => (Number.isInteger(l) ? l.toFixed(0) : l.toFixed(1));

export default function SimulatorPage({ sportSwitch }: { sportSwitch?: React.ReactNode }) {
  const q = useSearchParams();
  const router = useRouter();
  const [pos, setPos] = useState<NbaPosition>(() => (NBA_POSITIONS.includes(q.get("pos") as NbaPosition) ? (q.get("pos") as NbaPosition) : "G"));
  const [vals, setVals] = useState<Record<NbaStat, string>>(() => {
    const v = { ...EMPTY };
    for (const s of NBA_STATS) if (q.get(s)) v[s] = q.get(s)!;
    return v;
  });
  const [market, setMarket] = useState<NbaMarket>(() => (NBA_MARKETS.some((m) => m.key === q.get("market")) ? (q.get("market") as NbaMarket) : "Points"));
  const [tab, setTab] = useState<Tab>("table");
  const [fmt, setFmt] = useState<Fmt>("american");
  const [line, setLine] = useState<string>(q.get("line") ?? "");
  const [overPx, setOverPx] = useState<string>(q.get("over") ?? "");
  const [underPx, setUnderPx] = useState<string>(q.get("under") ?? "");
  const player = q.get("name");

  const means = useMemo(() => {
    const m: Partial<Record<NbaStat, number>> = {};
    for (const s of NBA_STATS) { const v = Number(vals[s]); if (vals[s] !== "" && Number.isFinite(v) && v >= 0) m[s] = Math.min(80, v); }
    return m;
  }, [vals]);
  const fg3Warn = (means.pts ?? 0) > 0 && (means.fg3m ?? 0) * 3 > (means.pts ?? 0);
  const ready = Object.keys(means).length > 0;

  // same inputs always give the same numbers (seeded by the inputs)
  const result = useMemo(() => {
    if (!ready) return null;
    const key = simKey(pos, means);
    return simulateNbaPlayer({ position: pos, means, seed: seedFor(key) });
  }, [pos, means, ready]);

  // keep the address in sync so a setup can be bookmarked or shared
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      p.set("sport", "NBA");
      p.set("pos", pos);
      for (const s of NBA_STATS) if (vals[s] !== "") p.set(s, vals[s]);
      if (market !== "Points") p.set("market", market);
      if (line) p.set("line", line);
      if (overPx) p.set("over", overPx);
      if (underPx) p.set("under", underPx);
      if (player) p.set("name", player);
      router.replace(`/simulator?${p.toString()}`, { scroll: false });
    }, 300);
    return () => clearTimeout(t);
  }, [pos, vals, market, line, overPx, underPx, player, router]);

  const mr = result?.markets[market];
  const mdef = NBA_MARKETS.find((m) => m.key === market)!;
  const missing = mdef.stats.filter((s) => means[s] == null);

  return (
    <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[320px_1fr]">
      <div className="flex items-center gap-3 lg:col-span-2">
        <h1 className="page-title text-xl font-bold">NBA Simulator</h1>
        {sportSwitch}
      </div>

      {/* ---------- inputs ---------- */}
      <section className="self-start rounded-xl border border-line bg-panel p-4">
        {player && <div className="mb-3 text-[15px] font-semibold text-strong">{player}</div>}
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Position</div>
        <div className="mb-4 grid grid-cols-5 gap-1 rounded-lg border border-line bg-panel-2/60 p-0.5" role="radiogroup" aria-label="Position">
          {NBA_POSITIONS.map((p) => (
            <button key={p} role="radio" aria-checked={pos === p} title={POS_LABEL[p]} onClick={() => setPos(p)}
              className={cx("h-8 rounded-md text-[13px] font-semibold", pos === p ? "bg-pos text-on-accent" : "text-muted hover:text-fg")}>{p}</button>
          ))}
        </div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Projected per game</div>
        <div className="space-y-1.5">
          {NBA_STATS.map((s) => (
            <label key={s} className="flex items-center justify-between gap-3">
              <span className="text-[13px]">{STAT_LABEL[s]}</span>
              <input inputMode="decimal" value={vals[s]} placeholder="0"
                onChange={(e) => setVals((v) => ({ ...v, [s]: e.target.value.replace(/[^0-9.]/g, "") }))}
                className="h-8 w-24 rounded-md border border-line bg-panel-2 px-2 text-right tabular-nums outline-none focus:border-pos" />
            </label>
          ))}
        </div>
        {fg3Warn && <p className="mt-2 text-[12px] text-warn">Points are below 3 × threes made; each game&apos;s points are raised to at least 3 × its threes.</p>}
        <div className="mt-4 flex gap-2">
          <button onClick={() => setVals({ ...EMPTY })} className="h-8 flex-1 rounded-md border border-line text-[13px] text-muted hover:text-fg">Clear</button>
          <button onClick={() => { setPos("G"); setVals({ pts: "24.5", reb: "5.2", ast: "6.8", blk: "0.4", stl: "1.1", tov: "2.9", fg3m: "2.6" }); }}
            className="h-8 flex-1 rounded-md border border-line text-[13px] text-muted hover:text-fg">Example</button>
        </div>
        {result && <p className="mt-3 text-[11px] text-dim">{result.nSims.toLocaleString()} simulated games · {result.ms.toFixed(0)} ms</p>}
      </section>

      {/* ---------- results ---------- */}
      <section className="min-w-0 rounded-xl border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <select value={market} onChange={(e) => setMarket(e.target.value as NbaMarket)}
            className="h-9 rounded-md border border-line bg-panel-2 px-2 text-[14px] font-semibold text-fg">
            {NBA_MARKETS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
          <div className="flex rounded-lg border border-line bg-panel-2/60 p-0.5 text-[13px]">
            {(["table", "graph", "summary"] as Tab[]).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cx("h-8 rounded-md px-3 capitalize", tab === t ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{t}</button>
            ))}
          </div>
          <div className="ml-auto flex rounded-lg border border-line bg-panel-2/60 p-0.5 text-[13px]">
            {([["american", "American"], ["prob", "Probability"]] as [Fmt, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setFmt(k)} className={cx("h-8 rounded-md px-3", fmt === k ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{l}</button>
            ))}
          </div>
        </div>

        {!result || !mr ? (
          <div className="p-10 text-center text-muted">Enter a projection on the left (or click <b>Example</b>) to simulate.</div>
        ) : (
          <div className="p-3">
            {missing.length > 0 && <p className="mb-2 text-[12px] text-warn">No projection for {missing.map((s) => STAT_LABEL[s]).join(", ")}; counted as 0.</p>}
            <PriceCheck mr={mr} line={line} setLine={setLine} overPx={overPx} setOverPx={setOverPx} underPx={underPx} setUnderPx={setUnderPx} fmt={fmt} />
            {tab === "table" && <LadderTable mr={mr} fmt={fmt} line={line === "" ? null : Number(line)} onPick={(l) => setLine(lineText(l))} />}
            {tab === "graph" && <Distribution mr={mr} line={line === "" ? null : Number(line)} />}
            {tab === "summary" && <Summary result={result} market={market} fmt={fmt} />}
          </div>
        )}
      </section>
    </div>
  );
}

function PriceCheck({ mr, line, setLine, overPx, setOverPx, underPx, setUnderPx, fmt }: {
  mr: MarketResult; line: string; setLine: (s: string) => void; overPx: string; setOverPx: (s: string) => void; underPx: string; setUnderPx: (s: string) => void; fmt: Fmt;
}) {
  const L = line === "" ? null : Number(line);
  const row = L != null && Number.isFinite(L) ? ladderAt(mr, Math.round(L * 2) / 2) : null;
  const side = (label: string, px: string, setPx: (s: string) => void, p: number | undefined, tone: string) => {
    const n = Number(px);
    const ok = px !== "" && Number.isFinite(n) && Math.abs(n) >= 100;
    const edge = ok && p != null && p > 0 && p < 1 ? edgeFromProb(n, p) : null;
    return (
      <div className="flex items-center gap-2">
        <span className={cx("w-12 text-[12px] font-semibold uppercase", tone)}>{label}</span>
        <span className="w-16 text-right text-[13px] tabular-nums text-muted">{p == null ? "" : fmt === "prob" ? fmtP(p) : fmtAm(fairAmerican(p))}</span>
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
        <span className="text-[12px] font-semibold uppercase text-muted">Line</span>
        <input value={line} onChange={(e) => setLine(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={mr.mean.toFixed(1)}
          className="h-8 w-20 rounded-md border border-line bg-panel-2 px-2 text-right tabular-nums outline-none focus:border-pos" />
      </label>
      <div className="space-y-1">
        <div className="flex gap-2 text-[11px] uppercase text-dim"><span className="w-12" /><span className="w-16 text-right">Fair</span><span className="w-20 text-right">Book</span><span className="w-20 text-right">Edge</span></div>
        {side("Over", overPx, setOverPx, row?.pOver, "text-pos")}
        {side("Under", underPx, setUnderPx, row?.pUnder, "text-neg")}
      </div>
      {row && row.pPush > 0 && <span className="text-[12px] text-warn">Push {(row.pPush * 100).toFixed(1)}% (removed)</span>}
    </div>
  );
}

function LadderTable({ mr, fmt, line, onPick }: { mr: MarketResult; fmt: Fmt; line: number | null; onPick: (l: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const focus = line != null && Number.isFinite(line) ? Math.round(line * 2) / 2 : Math.round(mr.mean * 2) / 2;
  const nearMean = Math.floor(mr.mean) + 0.5;
  // keep rows where something can still happen
  const rows = mr.ladder.filter((r) => r.pOver > 0.0005 || r.line <= nearMean);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${focus}"]`);
    if (el && box.current) box.current.scrollTop = el.offsetTop - box.current.clientHeight / 2;
  }, [focus, mr]);
  const cell = (p: number) => (fmt === "prob" ? fmtP(p) : fmtAm(fairAmerican(p)));
  return (
    <div ref={box} className="relative max-h-[520px] overflow-auto rounded-lg border border-line">
      <table className="w-full text-[14px] tabular-nums">
        <thead className="sticky top-0 z-10 bg-panel-2 text-[11px] uppercase tracking-wide text-muted">
          <tr><th className="px-4 py-2 text-left">Line</th><th className="px-4 text-right">Over</th><th className="px-4 text-right">Under</th><th className="px-4 text-right">Push</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isMean = r.line === nearMean, isFocus = r.line === focus;
            return (
              <tr key={r.line} data-line={r.line} onClick={() => onPick(r.line)}
                className={cx("cursor-pointer border-t border-line/60 hover:bg-panel-2/60", isFocus && "bg-pos/10", isMean && !isFocus && "bg-panel-2/50")}>
                <td className="px-4 py-1.5 font-semibold">{lineText(r.line)}{isMean && <span className="ml-2 text-[11px] font-normal text-muted">≈ mean</span>}</td>
                <td className="px-4 text-right text-pos">{cell(r.pOver)}</td>
                <td className="px-4 text-right text-neg">{cell(r.pUnder)}</td>
                <td className="px-4 text-right text-dim">{r.pPush > 0 ? `${(r.pPush * 100).toFixed(1)}%` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Distribution({ mr, line }: { mr: MarketResult; line: number | null }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const total = mr.histogram.reduce((a, h) => a + h.games, 0);
  let lo = 0, hi = mr.histogram.length - 1;
  while (lo < hi && mr.histogram[lo].games / total < 0.001) lo++;
  while (hi > lo && mr.histogram[hi].games / total < 0.001) hi--;
  const data = mr.histogram.slice(lo, hi + 1);
  const max = Math.max(...data.map((d) => d.games));
  const W = Math.max(w, 200), H = 260, pb = 22;
  const bw = W / data.length;
  const every = Math.max(1, Math.ceil(data.length / 14));
  const L = line != null && Number.isFinite(line) ? line : null;
  const xOf = (v: number) => (v - data[0].total + 0.5) * bw;
  return (
    <div ref={ref}>
      <svg width={W} height={H} className="block">
        {data.map((d, i) => {
          const h = ((H - pb - 8) * d.games) / max;
          const over = L != null && d.total > L, under = L != null && d.total < L;
          return <rect key={d.total} x={i * bw + 1} y={H - pb - h} width={Math.max(1, bw - 2)} height={h} rx={2}
            style={{ fill: over ? "var(--color-up)" : under ? "var(--color-down)" : "var(--color-muted)", opacity: L == null ? 0.6 : 0.8 }} />;
        })}
        {data.map((d, i) => i % every === 0 && <text key={d.total} x={i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize={11} style={{ fill: "var(--color-muted)" }}>{d.total}</text>)}
        {L != null && L >= data[0].total - 0.5 && L <= data[data.length - 1].total + 0.5 && (
          <line x1={xOf(L)} x2={xOf(L)} y1={0} y2={H - pb} strokeDasharray="4 3" strokeWidth={2} style={{ stroke: "var(--color-strong)" }} />
        )}
        <line x1={xOf(mr.mean)} x2={xOf(mr.mean)} y1={0} y2={H - pb} strokeWidth={1} style={{ stroke: "var(--color-warn, #eab308)" }} />
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-5 text-[12px] text-muted">
        <span><span className="mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: "var(--color-warn, #eab308)" }} />Mean {mr.mean.toFixed(2)}</span>
        {L != null ? <span>Dashed line: {lineText(L)} · green = over, red = under</span> : <span>Enter a line above to split over / under</span>}
      </div>
    </div>
  );
}

function Summary({ result, market, fmt }: { result: ReturnType<typeof simulateNbaPlayer>; market: NbaMarket; fmt: Fmt }) {
  const mr = result.markets[market];
  const prob = (p: number) => (fmt === "prob" ? fmtP(p) : fmtAm(fairAmerican(p)));
  const tiles: [string, string][] = [
    ["Mean", mr.mean.toFixed(2)], ["Median", String(mr.median)], ["Std dev", mr.sd.toFixed(2)],
    ["Double-double", prob(result.doubleDouble)], ["Triple-double", prob(result.tripleDouble)],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map(([l, v]) => (
          <div key={l} className="rounded-lg border border-line bg-panel-2/40 p-3">
            <div className="text-[11px] uppercase tracking-wide text-muted">{l}</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-strong">{v}</div>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-[13px] tabular-nums">
          <thead className="bg-panel-2 text-[11px] uppercase tracking-wide text-muted">
            <tr><th className="px-3 py-2 text-left">Market</th><th className="px-3 text-right">Mean</th><th className="px-3 text-right">Median</th><th className="px-3 text-right">SD</th><th className="px-3 text-right">Line ≈ mean</th><th className="px-3 text-right">Over</th><th className="px-3 text-right">Under</th></tr>
          </thead>
          <tbody>
            {NBA_MARKETS.map((m) => {
              const r = result.markets[m.key];
              const l = Math.floor(r.mean) + 0.5;
              const row = ladderAt(r, l);
              return (
                <tr key={m.key} className={cx("border-t border-line/60", m.key === market && "bg-pos/10")}>
                  <td className="px-3 py-1.5 font-medium">{m.label}</td>
                  <td className="px-3 text-right">{r.mean.toFixed(2)}</td>
                  <td className="px-3 text-right">{r.median}</td>
                  <td className="px-3 text-right">{r.sd.toFixed(2)}</td>
                  <td className="px-3 text-right">{lineText(l)}</td>
                  <td className="px-3 text-right text-pos">{prob(row.pOver)}</td>
                  <td className="px-3 text-right text-neg">{prob(row.pUnder)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

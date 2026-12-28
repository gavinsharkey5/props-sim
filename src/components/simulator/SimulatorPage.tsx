"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { simulateNbaPlayer, ladderAt, seedFor, simKey, NBA_MARKETS, type NbaMarket } from "@/lib/nbaSim/engine";
import { NBA_POSITIONS, NBA_STATS, type NbaPosition, type NbaStat } from "@/lib/nbaSim/params";
import { cx } from "../ui";
import {
  Distribution, EmptyResults, InputButtons, LinesTable, NumberField, PriceCheck, ResultsCard, Seg, SimLayout, Tiles,
  fmtFair, lineText, parseLine, type Fmt, type PricedLine,
} from "./parts";

const STAT_LABEL: Record<NbaStat, string> = { pts: "Points", reb: "Rebounds", ast: "Assists", blk: "Blocks", stl: "Steals", tov: "Turnovers", fg3m: "Threes made" };
const POS_LABEL: Record<NbaPosition, string> = { G: "Guard", GF: "Guard / Forward", F: "Forward", FC: "Forward / Center", C: "Center" };
const EMPTY: Record<NbaStat, string> = { pts: "", reb: "", ast: "", blk: "", stl: "", tov: "", fg3m: "" };

type Tab = "lines" | "graph" | "summary";
const TABS: { key: Tab; label: string }[] = [{ key: "lines", label: "Lines" }, { key: "graph", label: "Graph" }, { key: "summary", label: "Summary" }];

export default function SimulatorPage() {
  const q = useSearchParams();
  const router = useRouter();
  const [pos, setPos] = useState<NbaPosition>(() => (NBA_POSITIONS.includes(q.get("pos") as NbaPosition) ? (q.get("pos") as NbaPosition) : "G"));
  const [vals, setVals] = useState<Record<NbaStat, string>>(() => {
    const v = { ...EMPTY };
    for (const s of NBA_STATS) if (q.get(s)) v[s] = q.get(s)!;
    return v;
  });
  const [market, setMarket] = useState<NbaMarket>(() => (NBA_MARKETS.some((m) => m.key === q.get("market")) ? (q.get("market") as NbaMarket) : "Points"));
  const [tab, setTab] = useState<Tab>("lines");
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

  const lines = useMemo<PricedLine[]>(() => (mr?.ladder ?? []).map((r) => ({ line: r.line, over: r.pOver, under: r.pUnder, push: r.pPush })), [mr]);
  const nearMean = Math.floor(mr?.mean ?? 0) + 0.5;
  // keep rows where something can still happen
  const shown = useMemo(() => lines.filter((r) => r.over > 0.0005 || r.line <= nearMean), [lines, nearMean]);
  const L = parseLine(line);

  return (
    <SimLayout sport="NBA"
      sub={<>{player && <><b className="font-semibold text-fg">{player}</b> · </>}<span title={POS_LABEL[pos]}>{pos}</span> · {(result?.nSims ?? 10000).toLocaleString()} sims</>}
      inputs={
        <>
          <Seg fill label="Position" value={pos} options={NBA_POSITIONS.map((p) => ({ key: p, label: p, title: POS_LABEL[p] }))} onChange={setPos} />
          <h2 className="mb-3 mt-5 text-[15px] font-semibold text-strong">Your Projection</h2>
          <div className="grid grid-cols-2 gap-3">
            {NBA_STATS.map((s) => <NumberField key={s} label={STAT_LABEL[s]} value={vals[s]} onChange={(v) => setVals((p) => ({ ...p, [s]: v }))} />)}
          </div>
          {fg3Warn && <p className="mt-3 text-[12.5px] text-warn">Points are below 3 × threes made; each game&apos;s points are raised to at least 3 × its threes.</p>}
          <InputButtons onClear={() => setVals({ ...EMPTY })} onExample={() => { setPos("G"); setVals({ pts: "24.5", reb: "5.2", ast: "6.8", blk: "0.4", stl: "1.1", tov: "2.9", fg3m: "2.6" }); }} />
        </>
      }
    >
      {!result || !mr ? <EmptyResults what="at least one projected stat" /> : (
        <>
          <PriceCheck
            market={
              <label className="block">
                <span className="mb-1.5 block text-[13px] text-muted">Market</span>
                <select value={market} onChange={(e) => setMarket(e.target.value as NbaMarket)} className="h-10 rounded-lg border border-line bg-bg px-3 text-[15px] font-semibold text-strong">
                  {NBA_MARKETS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </label>
            }
            rows={lines} line={line} setLine={setLine} overPx={overPx} setOverPx={setOverPx} underPx={underPx} setUnderPx={setUnderPx} fmt={fmt} placeholder={mr.mean.toFixed(1)}
          />
          <ResultsCard tab={tab} tabs={TABS} setTab={setTab} fmt={fmt} setFmt={setFmt}>
            {missing.length > 0 && <p className="mb-3 text-[12.5px] text-warn">No projection for {missing.map((s) => STAT_LABEL[s]).join(", ")}; counted as 0.</p>}
            {tab === "lines" && <LinesTable rows={shown} fmt={fmt} line={L} mark={nearMean} markLabel="near average" onPick={(l) => setLine(lineText(l))} />}
            {tab === "graph" && <Distribution trim={0.001} data={mr.histogram} line={L} mean={mr.mean} />}
            {tab === "summary" && <Summary result={result} market={market} fmt={fmt} />}
          </ResultsCard>
        </>
      )}
    </SimLayout>
  );
}

function Summary({ result, market, fmt }: { result: ReturnType<typeof simulateNbaPlayer>; market: NbaMarket; fmt: Fmt }) {
  const mr = result.markets[market];
  const th = "whitespace-nowrap px-3 py-2 text-right font-medium";
  return (
    <div className="space-y-5">
      <Tiles items={[
        ["Average", mr.mean.toFixed(2)], ["Median", String(mr.median)], ["Std dev", mr.sd.toFixed(2)],
        ["Double-double", fmtFair(result.doubleDouble, fmt)], ["Triple-double", fmtFair(result.tripleDouble, fmt)],
      ]} />
      <div className="overflow-x-auto">
        <table className="w-full text-[14px] tabular-nums">
          <thead className="text-[12px] text-muted">
            <tr><th className={cx(th, "!text-left")}>Market</th><th className={th}>Average</th><th className={th}>Median</th><th className={th}>Std Dev</th><th className={th}>Line</th><th className={th}>Over</th><th className={th}>Under</th></tr>
          </thead>
          <tbody>
            {NBA_MARKETS.map((m) => {
              const r = result.markets[m.key];
              const l = Math.floor(r.mean) + 0.5;
              const row = ladderAt(r, l);
              return (
                <tr key={m.key} className={cx("border-t border-line/60", m.key === market && "bg-panel-2")}>
                  <td className="whitespace-nowrap px-3 py-1.5 font-semibold text-strong">{m.label}</td>
                  <td className="px-3 text-right">{r.mean.toFixed(2)}</td>
                  <td className="px-3 text-right">{r.median}</td>
                  <td className="px-3 text-right text-muted">{r.sd.toFixed(2)}</td>
                  <td className="px-3 text-right">{lineText(l)}</td>
                  <td className="px-3 text-right">{fmtFair(row.pOver, fmt)}</td>
                  <td className="px-3 text-right">{fmtFair(row.pUnder, fmt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

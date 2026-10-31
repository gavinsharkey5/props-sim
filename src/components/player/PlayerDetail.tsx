"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import { marketSeries, hitRate, type Side } from "@/lib/evaluate";
import { marketStats } from "@/lib/markets";
import { BOOK_BY_KEY, SPORTS, type Sport } from "@/lib/types";
import { formatOdds, formatPct } from "@/lib/odds";
import GameChart from "./GameChart";
import SimHistogram from "./SimHistogram";
import LineHistory from "./LineHistory";
import { GradeBadge, Headshot, Pill, TeamLogo, cx, edgeBg, fmtDay, fmtLine, fmtTime, hitColor } from "../ui";
import { IArrowDown, IArrowUp, IChart, IShare, IStar } from "../icons";

type Range = "l5" | "l10" | "l20" | "season" | "h2h";

export default function PlayerDetail() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const app = useApp();
  const idSport = id.split("-")[0] as Sport;
  const sport: Sport = SPORTS.includes(idSport) ? idSport : app.sport;
  useEffect(() => { if (sport !== app.sport) app.setSport(sport); }, [sport]); // eslint-disable-line react-hooks/exhaustive-deps
  const { slate, evals, loading } = useEvaluated(sport);

  const [range, setRange] = useState<Range>("l10");
  const [venue, setVenue] = useState<"all" | "home" | "away">("all");
  const [without, setWithout] = useState<string>("");
  const [minMin, setMinMin] = useState(0);
  const [sideOverride, setSideOverride] = useState<Side | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [overrideText, setOverrideText] = useState("");
  const fmt = app.settings.oddsFormat;

  const mine = useMemo(() => evals.filter((e) => e.player.id === id), [evals, id]);
  const markets = useMemo(() => Array.from(new Map(mine.filter((e) => !e.prop.alt).map((e) => [e.market.key, e.market])).values()), [mine]);
  const marketKey = search.get("market") && markets.some((m) => m.key === search.get("market")) ? search.get("market")! : markets[0]?.key;
  const lines = mine.filter((e) => e.market.key === marketKey).sort((a, b) => a.line - b.line);
  const main = lines.find((e) => !e.prop.alt) ?? lines[0];
  const lineParam = search.get("line");
  const e = lines.find((x) => String(x.line) === lineParam) ?? main;

  useEffect(() => { setSideOverride(null); setOverrideText(""); }, [marketKey, e?.line]);

  if (loading || !slate) return <div className="p-8 text-muted">Loading…</div>;
  const player = slate.players[id];
  if (!player) return <div className="p-8 text-muted">Player not found on today&apos;s {sport} slate. <Link className="text-pos" href="/">Back to props</Link></div>;
  if (!e) return <div className="p-8 text-muted">No props posted for {player.name}.</div>;

  const side: Side = sideOverride ?? e.side;
  const team = slate.teams[player.teamId];
  const logs = slate.logs[id] ?? [];
  const allVals = marketSeries(logs, e.market);
  const teammates = Object.values(slate.players).filter((p) => p.teamId === player.teamId && p.id !== id && logs.some((g) => g.without?.includes(p.id)));

  let idx = logs.map((_, i) => i);
  if (venue !== "all") idx = idx.filter((i) => logs[i].home === (venue === "home"));
  if (without) idx = idx.filter((i) => logs[i].without?.includes(without));
  if (minMin) idx = idx.filter((i) => logs[i].minutes >= minMin);
  if (range === "season") idx = idx.filter((i) => logs[i].season === slate.currentSeason);
  if (range === "h2h") idx = idx.filter((i) => logs[i].oppId === e.opp.id);
  if (range === "l5") idx = idx.slice(-5);
  if (range === "l10") idx = idx.slice(-10);
  if (range === "l20") idx = idx.slice(-20);
  const chartGames = idx.map((i) => logs[i]);
  const chartVals = idx.map((i) => allVals[i]);
  const hr = hitRate(chartVals, e.line, side);
  const l10 = allVals.slice(-10);
  const l10avg = l10.length ? l10.reduce((a, b) => a + b, 0) / l10.length : 0;

  // positional rank: L10 avg among same-position players on the slate with this market
  const peers = evals.filter((x) => x.market.key === e.market.key && !x.prop.alt && x.player.pos === player.pos);
  const peerAvg = peers.map((x) => ({ id: x.player.id, v: x.avgL10 ?? 0 })).sort((a, b) => b.v - a.v);
  const posRank = peerAvg.findIndex((x) => x.id === id) + 1;

  const stats = marketStats(e.market);
  const allowed = stats.reduce((a, k) => a + (slate.allowed[e.opp.id]?.[player.pos]?.[k] ?? 0), 0);
  const seasonVals = allVals.filter((_, i) => logs[i].season === slate.currentSeason);
  const seasonAvg = seasonVals.length ? seasonVals.reduce((a, b) => a + b, 0) / seasonVals.length : 0;
  const watchOn = app.watchlist.includes(e.watchKey);

  const setQuery = (m: string, l?: number) => router.replace(`/player/${id}?market=${m}${l != null ? `&line=${l}` : ""}`, { scroll: false });

  const sortedBooks = [...e.books].sort((a, b) => (a.line === e.line ? 0 : 1) - (b.line === e.line ? 0 : 1) || (side === "over" ? (b.over ?? -9999) - (a.over ?? -9999) : (b.under ?? -9999) - (a.under ?? -9999)));

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative">
          <Headshot name={player.name} color={team.color} size={64} src={player.headshot} />
          <span className="absolute -bottom-1 -right-1"><TeamLogo team={team} size={24} /></span>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{player.name}</h1>
          <div className="text-sm text-muted">{team.name} · {player.pos}</div>
        </div>
        <button onClick={() => app.toggleWatch(e.watchKey)} className="rounded-lg border border-line p-2 hover:bg-panel-2" aria-label="Watch"><IStar className={cx("h-5 w-5", watchOn ? "text-yellow-400" : "text-muted")} filled={watchOn} /></button>
        <button onClick={() => navigator.clipboard?.writeText(window.location.href)} className="rounded-lg border border-line p-2 text-muted hover:bg-panel-2" aria-label="Copy link" title="Copy link"><IShare className="h-5 w-5" /></button>
      </div>

      {/* market tabs */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {markets.map((m) => <Pill key={m.key} active={m.key === marketKey} onClick={() => setQuery(m.key)}>{m.label}</Pill>)}
      </div>

      {/* stat strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="L10 Avg">
          <span className="flex items-center gap-1">{e.market.binary ? `${Math.round(l10avg * 100)}%` : l10avg.toFixed(1)}{l10avg > e.line ? <IArrowUp className="h-4 w-4 text-pos" /> : <IArrowDown className="h-4 w-4 text-neg" />}</span>
        </Stat>
        <Stat label="Line">
          <select value={e.line} onChange={(ev) => setQuery(e.market.key, +ev.target.value)} className="bg-transparent font-bold outline-none">
            {lines.map((x) => <option key={x.line} value={x.line}>{e.market.binary ? "Yes" : fmtLine(x.line)}{x.prop.alt ? " (alt)" : ""}</option>)}
          </select>
        </Stat>
        <Stat label="Prop">
          <div className="flex items-center gap-1">
            {(["over", "under"] as Side[]).map((s) => (
              <button key={s} onClick={() => setSideOverride(s)} className={cx("rounded px-1.5 text-xs", side === s ? (s === "over" ? "bg-pos/20 text-pos" : "bg-neg/20 text-neg") : "text-muted")}>{e.market.binary ? (s === "over" ? "Yes" : "No") : s === "over" ? "O" : "U"}</button>
            ))}
            <span className="truncate text-sm">{e.market.short}</span>
          </div>
        </Stat>
        <Stat label={`Hit rate (${range.toUpperCase()})`}><span className={hitColor(hr.rate)}>{hr.rate != null ? `${Math.round(hr.rate * 100)}%` : "—"} <span className="text-xs text-muted">{hr.hits}/{hr.n}</span></span></Stat>
        <Stat label={`Rank among ${player.pos}s`}><span>{posRank > 0 ? `#${posRank}` : "—"} <span className="text-xs text-muted">of {peerAvg.length}</span></span></Stat>
        <Stat label="Opponent">
          <span className="flex items-center gap-1.5 text-sm"><TeamLogo team={e.opp} size={18} />{e.game.homeId === team.id ? "vs" : "@"} {e.opp.abbr} <span className="text-xs text-muted">{fmtDay(e.game.start)} {fmtTime(e.game.start)}</span></span>
        </Stat>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {/* chart */}
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-line bg-panel-2 p-0.5 text-xs">
                {(["l5", "l10", "l20", "season", "h2h"] as Range[]).map((r) => (
                  <button key={r} onClick={() => setRange(r)} className={cx("rounded-md px-2.5 py-1 uppercase", range === r ? "bg-bg text-fg" : "text-muted")}>{r === "season" ? "SZN" : r}</button>
                ))}
              </div>
              <select value={venue} onChange={(ev) => setVenue(ev.target.value as typeof venue)} className="h-7 rounded-md border border-line bg-panel-2 px-2 text-xs">
                <option value="all">Home & Away</option><option value="home">Home</option><option value="away">Away</option>
              </select>
              <select value={without} onChange={(ev) => setWithout(ev.target.value)} className="h-7 rounded-md border border-line bg-panel-2 px-2 text-xs">
                <option value="">With all teammates</option>
                {teammates.map((t) => <option key={t.id} value={t.id}>Without {t.name}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-muted">
                {sport === "NBA" ? "Min" : "Snaps"} ≥
                <input type="number" value={minMin || ""} onChange={(ev) => setMinMin(+ev.target.value || 0)} className="h-7 w-14 rounded-md border border-line bg-panel-2 px-1.5 text-fg" />
              </label>
              <a href="#matchup" className="ml-auto flex items-center gap-2 text-xs text-muted">Matchup <GradeBadge g={e.grade} /></a>
            </div>
            <GameChart games={chartGames} values={chartVals} line={e.line} teams={slate.teams} side={side} />
          </section>

          {/* simulation */}
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="font-semibold">Projection simulator</h2>
              {e.projection != null && <span className="text-sm text-muted">Projection <b className="text-fg">{e.market.binary ? `${(e.projection * 100).toFixed(1)}%` : e.projection.toFixed(2)}</b></span>}
              {e.model && !e.market.binary && (
                <form className="ml-auto flex items-center gap-1.5 text-xs" onSubmit={(ev) => { ev.preventDefault(); const v = parseFloat(overrideText); app.setOverride(e.watchKey, isFinite(v) ? v : null); }}>
                  <span className="text-muted">Override</span>
                  <input value={overrideText} onChange={(ev) => setOverrideText(ev.target.value)} placeholder={e.projection?.toFixed(1)} className="h-7 w-20 rounded-md border border-line bg-panel-2 px-2" />
                  <button className="h-7 rounded-md bg-panel-2 px-2 text-fg">Set</button>
                  {app.overrides[e.watchKey] != null && <button type="button" onClick={() => app.setOverride(e.watchKey, null)} className="h-7 px-1 text-neg">Clear</button>}
                </form>
              )}
            </div>
            {e.model ? <SimHistogram model={e.model} line={e.line} binary={e.market.binary} /> : (
              <div className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">
                {e.market.model.type === "none" ? "This market has no projection model (odds only)." : <>No projection for this player. <Link href="/projections" className="text-pos">Upload projections</Link> to see the simulated distribution, fair odds and edge.</>}
              </div>
            )}
          </section>

          {/* odds table */}
          <section className="overflow-hidden rounded-xl border border-line bg-panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="font-semibold">Odds</h2>
              {e.fair && <span className="text-xs text-muted">Fair @ {fmtLine(e.line)}: O {formatOdds(e.fair.over, fmt)} / U {formatOdds(e.fair.under, fmt)}</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-muted">
                  <tr className="border-b border-line">
                    <th className="px-4 py-2 text-left">Book</th><th className="px-2 text-center">Line</th>
                    <th className="px-2 text-center">Over</th><th className="px-2 text-center">Under</th>
                    <th className="px-2 text-center">Fair O</th><th className="px-2 text-center">Edge O</th>
                    <th className="px-2 text-center">Fair U</th><th className="px-2 text-center">Edge U</th>
                    <th className="px-2 text-center" title={`${app.settings.kellyFraction}× Kelly on $${app.settings.bankroll} bankroll`}>Kelly</th>
                    <th className="px-2" />
                  </tr>
                </thead>
                <tbody>
                  {sortedBooks.map((b) => {
                    const bk = BOOK_BY_KEY[b.book];
                    const bestO = e.best.over?.odds === b.over && b.line === e.line;
                    const bestU = e.best.under?.odds === b.under && b.line === e.line;
                    const sEdge = side === "over" ? b.edgeOver : b.edgeUnder;
                    const sOdds = side === "over" ? b.over : b.under;
                    const sP = side === "over" ? b.pOver : b.pUnder;
                    let kelly: number | null = null;
                    if (sEdge != null && sOdds != null && sP != null && sEdge > 0) {
                      const dec = sOdds > 0 ? sOdds / 100 : 100 / -sOdds;
                      kelly = Math.max(0, (dec * sP - (1 - sP)) / dec) * app.settings.kellyFraction * app.settings.bankroll;
                    }
                    return (
                      <tr key={b.book} className="border-b border-line/60 last:border-0">
                        <td className="px-4 py-2">
                          <div className="font-medium">{bk?.name ?? b.book}</div>
                          {b.liquidity != null && <div className="text-[10px] text-dim">${b.liquidity.toLocaleString()} liquidity</div>}
                        </td>
                        <td className={cx("px-2 text-center tabular-nums", b.line !== e.line && "text-warn")}>{e.market.binary ? "—" : fmtLine(b.line)}</td>
                        <td className={cx("px-2 text-center tabular-nums", bestO && "font-bold text-pos")}>{formatOdds(b.over, fmt)}</td>
                        <td className={cx("px-2 text-center tabular-nums", bestU && "font-bold text-pos")}>{formatOdds(b.under, fmt)}</td>
                        <td className="px-2 text-center tabular-nums text-muted">{formatOdds(b.fairOver, fmt)}</td>
                        <td className="px-2 text-center tabular-nums" style={{ background: edgeBg(b.edgeOver) }}>{formatPct(b.edgeOver)}</td>
                        <td className="px-2 text-center tabular-nums text-muted">{formatOdds(b.fairUnder, fmt)}</td>
                        <td className="px-2 text-center tabular-nums" style={{ background: edgeBg(b.edgeUnder) }}>{formatPct(b.edgeUnder)}</td>
                        <td className="px-2 text-center tabular-nums">{kelly ? `$${kelly.toFixed(0)}` : <span className="text-dim">—</span>}</td>
                        <td className="px-2 text-right">
                          <button onClick={() => setHistory(b.book)} className="rounded p-1 text-muted hover:bg-panel-2 hover:text-fg" title="Line history"><IChart /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* matchup */}
        <aside id="matchup" className="space-y-4">
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-3 flex items-center gap-3">
              <TeamLogo team={e.opp} size={36} />
              <div className="flex-1">
                <div className="font-semibold">{e.opp.name}</div>
                <div className="text-xs text-muted">{e.opp.record} · #{e.opp.confRank} in {e.opp.conference}</div>
              </div>
              <GradeBadge g={e.grade} size="lg" />
            </div>
            <div className="mb-4 flex items-center gap-1">
              <span className="mr-1 text-[11px] text-muted">Recent</span>
              {e.opp.recent?.map((r, i) => <span key={i} className={cx("flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold", r === "W" ? "bg-pos/20 text-pos" : "bg-neg/20 text-neg")}>{r}</span>)}
            </div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Matchup overview</h3>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-panel-2 p-2">
                <div className="text-lg font-bold">{e.market.binary ? `${Math.round(seasonAvg * 100)}%` : seasonAvg.toFixed(1)}</div>
                <div className="text-[10px] text-muted">{player.name.split(" ").slice(-1)[0]} season avg</div>
              </div>
              <div className="rounded-lg bg-panel-2 p-2">
                <div className="text-lg font-bold">{e.market.binary ? "—" : allowed.toFixed(1)}</div>
                <div className="text-[10px] text-muted">{e.opp.abbr} allows to {player.pos}</div>
              </div>
            </div>
            <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Matchup favorability</h3>
            {e.dvpRank != null && e.dvpFavor != null ? (
              <>
                <div className="relative h-2.5 rounded-full bg-gradient-to-r from-neg via-yellow-500 to-pos">
                  <span className="absolute top-1/2 h-4 w-1.5 -translate-y-1/2 rounded bg-white shadow" style={{ left: `calc(${e.dvpFavor * 100}% - 3px)` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[10px] text-muted">
                  <span>Tough</span>
                  <span className="text-fg">DVP rank {e.dvpRank} / {slate.dvpTeams} ({side})</span>
                  <span>Favorable</span>
                </div>
              </>
            ) : <div className="text-xs text-dim">No defensive data.</div>}
          </section>
          <section className="rounded-xl border border-line bg-panel p-4 text-sm">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Hit rates · {e.market.binary ? "Yes" : `${side === "over" ? "O" : "U"} ${fmtLine(e.line)}`}</h3>
            {(["l5", "l10", "l20", "season", "h2h"] as Range[]).map((r) => {
              const vals = r === "season" ? seasonVals : r === "h2h" ? allVals.filter((_, i) => logs[i].oppId === e.opp.id) : allVals.slice(-({ l5: 5, l10: 10, l20: 20 } as Record<string, number>)[r]);
              const h = hitRate(vals, e.line, side);
              return (
                <div key={r} className="flex items-center gap-2 py-1">
                  <span className="w-12 text-xs uppercase text-muted">{r === "season" ? "SZN" : r}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel-2"><div className={cx("h-full", (h.rate ?? 0) >= 0.6 ? "bg-pos" : (h.rate ?? 0) < 0.4 ? "bg-neg" : "bg-muted")} style={{ width: `${(h.rate ?? 0) * 100}%` }} /></div>
                  <span className={cx("w-16 text-right text-xs", hitColor(h.rate))}>{h.rate != null ? `${Math.round(h.rate * 100)}%` : "—"} <span className="text-dim">{h.hits}/{h.n}</span></span>
                </div>
              );
            })}
          </section>
        </aside>
      </div>
      {history && <LineHistory sport={sport} propId={e.prop.id} book={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-0.5 text-base font-bold">{children}</div>
    </div>
  );
}

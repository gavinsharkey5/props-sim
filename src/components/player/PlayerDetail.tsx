"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import { marketSeries, hitRate, type Side } from "@/lib/evaluate";
import { SPORTS, type Sport } from "@/lib/types";
import { formatOdds, formatPct } from "@/lib/odds";
import GameChart from "./GameChart";
import SimHistogram from "./SimHistogram";
import LineHistory from "./LineHistory";
import DefensePanel from "./DefensePanel";
import ModelPanel from "../model/ModelPanel";
import { simulatorHref } from "@/lib/nbaSim/link";
import { nflSimulatorHref } from "@/lib/nflSim/link";
import { BookBadge, GradeBadge, Headshot, Pill, TeamLogo, cx, edgeBg, fmtDay, fmtLine, fmtTime, hitColor } from "../ui";
import { IChart, IShare, IStar } from "../icons";
import { SortTh, oddsKey, sortControl, sortRows, type SortState } from "../sortable";

type Range = "l5" | "l10" | "l20" | "l30" | "season" | "last" | "h2h";

export default function PlayerDetail() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const app = useApp();
  const idSport = id.split("-")[0] as Sport;
  const sport: Sport = SPORTS.includes(idSport) ? idSport : app.sport;
  useEffect(() => { if (sport !== app.sport) app.setSport(sport); }, [sport]); // eslint-disable-line react-hooks/exhaustive-deps
  const { slate, odds, evals, loading, projections } = useEvaluated(sport);
  const [bookSort, setBookSort] = useState<SortState>({ key: null, dir: -1 });

  const [range, setRange] = useState<Range>("l10");
  const [venue, setVenue] = useState<"all" | "home" | "away">("all");
  const [without, setWithout] = useState<string>("");
  const [minMin, setMinMin] = useState(0);
  const [sideOverride, setSideOverride] = useState<Side | null>(null);
  const [showOther, setShowOther] = useState(false);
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

  useEffect(() => { setSideOverride(null); setOverrideText(""); setShowOther(false); }, [marketKey, e?.line]);

  if (loading || !slate) return <div className="p-8 text-muted">Loading…</div>;
  const player = slate.players[id];
  if (!player) return <div className="p-8 text-muted">Player not found on today&apos;s {sport} slate. <Link className="text-pos" href="/props">Back to props</Link></div>;
  if (!e) return <div className="p-8 text-muted">No props posted for {player.name}.</div>;

  const side: Side = sideOverride ?? e.side;
  const isOver = side === "over";
  const team = slate.teams[player.teamId];
  const logs = slate.logs[id] ?? [];
  const allVals = marketSeries(logs, e.market);
  const teammates = Object.values(slate.players).filter((p) => p.teamId === player.teamId && p.id !== id && logs.some((g) => g.without?.includes(p.id)));
  const cs = slate.currentSeason;
  const seasonTag = (y: number) => `${String(y % 100).padStart(2, "0")}/${String((y + 1) % 100).padStart(2, "0")}`;

  // filters apply to every range so the hit rates on the range bar match the chart
  let base = logs.map((_, i) => i);
  if (venue !== "all") base = base.filter((i) => logs[i].home === (venue === "home"));
  if (without) base = base.filter((i) => logs[i].without?.includes(without));
  const hasMin = logs.some((g) => g.minutes != null); // snaps aren't known for every sport
  if (minMin && hasMin) base = base.filter((i) => (logs[i].minutes ?? -1) >= minMin);
  const pick = (r: Range) => {
    const cur = base.filter((i) => logs[i].season === cs);
    switch (r) {
      case "season": return cur;
      case "last": return base.filter((i) => logs[i].season === cs - 1);
      case "h2h": return base.filter((i) => logs[i].oppId === e.opp.id);
      default: return base.slice(-({ l5: 5, l10: 10, l20: 20, l30: 30 } as Record<string, number>)[r]);
    }
  };
  const RANGES: [Range, string][] = [["l5", "L5"], ["l10", "L10"], ["l20", "L20"], ["l30", "L30"], ["season", seasonTag(cs)], ["last", seasonTag(cs - 1)], ["h2h", `H2H`]];
  const idx = pick(range);
  const chartGames = idx.map((i) => logs[i]);
  const chartVals = idx.map((i) => allVals[i]);
  const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  const chartAvg = avg(chartVals);
  const showNum = (v: number | null | undefined) => (v == null ? "—" : e.market.binary ? `${Math.round(v * 100)}%` : v.toFixed(1));

  // price/edge on the chosen side at this line
  const atLine = e.books.filter((b) => b.line === e.line);
  const sidePrices = atLine
    .map((b) => ({ book: b.book, odds: isOver ? b.over : b.under, edge: isOver ? b.edgeOver : b.edgeUnder }))
    .filter((b): b is { book: string; odds: number; edge: number | undefined } => b.odds != null)
    .sort((a, b) => b.odds - a.odds);
  const best = sidePrices[0];
  const fair = e.fair ? (isOver ? e.fair.over : e.fair.under) : null;
  const watchOn = app.watchlist.includes(e.watchKey);
  const setQuery = (m: string, l?: number) => router.replace(`/player/${id}?market=${m}${l != null ? `&line=${l}` : ""}`, { scroll: false });
  const bookSp = sortControl(bookSort, setBookSort, ["book"]);
  const sortedBooks = [...e.books].sort((a, b) => Math.abs(a.line - e.line) - Math.abs(b.line - e.line) || (isOver ? (b.over ?? -9999) - (a.over ?? -9999) : (b.under ?? -9999) - (a.under ?? -9999)));
  // one row per book, at its line closest to this one; its other lines go in a collapsed list
  const mainRows: typeof sortedBooks = [], otherRows: typeof sortedBooks = [];
  for (const b of sortedBooks) (mainRows.some((x) => x.book === b.book) ? otherRows : mainRows).push(b);
  const lean = (s: Side) => (e.market.binary ? (s === "over" ? "Yes" : "No") : s === "over" ? "Over" : "Under");

  const sortBooks = (rows: typeof sortedBooks) => sortRows(rows, { book: (b) => b.book, line: (b) => b.line, over: (b) => oddsKey(b.over), under: (b) => oddsKey(b.under) }, bookSort);
  const bookRow = (b: (typeof sortedBooks)[number]) => {
    const offLine = b.line !== e.line;
    const cell = (odds: number | null | undefined, edge: number | null | undefined, isBest: boolean, active: boolean) => (
      <td className={cx("px-2 py-1.5 text-center", !active && "opacity-50")}>
        <div className={cx("tabular-nums", isBest ? "font-bold text-up" : "font-semibold text-fg")}>{formatOdds(odds, fmt)}</div>
        {edge != null && odds != null && <div className="mx-auto mt-0.5 w-fit rounded px-1.5 text-[11px] tabular-nums" style={{ background: edgeBg(edge) }}><span className={edge > 0 ? "text-fg" : "text-dim"}>{formatPct(edge)}</span></div>}
      </td>
    );
    return (
      <tr key={b.book + b.line} className="border-b border-line/60 last:border-0">
        <td className="px-4 py-2">
          <BookBadge book={b.book} size="md" />
          {b.liquidity != null && <div className="text-[10px] text-dim">${b.liquidity.toLocaleString()} liquidity</div>}
        </td>
        <td className={cx("px-2 text-center tabular-nums", offLine ? "text-yellow-400" : "text-muted")}>{e.market.binary ? "—" : fmtLine(b.line)}</td>
        {cell(b.over, b.edgeOver, !offLine && e.best.over?.odds === b.over, isOver)}
        {cell(b.under, b.edgeUnder, !offLine && e.best.under?.odds === b.under, !isOver)}
        <td className="pr-3 text-right">
          {odds?.meta?.lineHistory && <button onClick={() => setHistory(b.book)} className="rounded p-1 text-muted hover:bg-panel-2 hover:text-fg" title="Line history"><IChart /></button>}
        </td>
      </tr>
    );
  };

  return (
    <div className="max-w-[1400px] space-y-4">
      {/* ---------- header ---------- */}
      <section className="rounded-xl border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          <div className="relative shrink-0">
            <Headshot name={player.name} color={team.color} size={68} src={player.headshot} />
            <span className="absolute -bottom-1 -right-1"><TeamLogo team={team} size={24} /></span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-2xl font-bold">{player.name}</h1>
              <button onClick={() => app.toggleWatch(e.watchKey)} className="rounded-md p-1.5 hover:bg-panel-2" aria-label="Watch" title="Watchlist"><IStar className={cx("h-4 w-4", watchOn ? "text-yellow-400" : "text-muted")} filled={watchOn} /></button>
              <button onClick={() => navigator.clipboard?.writeText(window.location.href)} className="rounded-md p-1.5 text-muted hover:bg-panel-2" aria-label="Copy link" title="Copy link"><IShare className="h-4 w-4" /></button>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted">
              <span>{team.name}{player.pos && ` · ${player.pos}`}</span>
              <span className="text-dim">|</span>
              <span className="flex items-center gap-1.5 text-fg"><TeamLogo team={e.opp} size={16} />{e.game.homeId === team.id ? "vs" : "@"} {e.opp.abbr}</span>
              <span>{fmtDay(e.game.start)} {fmtTime(e.game.start)}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-stretch gap-2">
            <Tile label="Line">
              <select value={e.line} onChange={(ev) => setQuery(e.market.key, +ev.target.value)} className="bg-transparent text-[17px] font-bold outline-none">
                {lines.map((x) => <option key={x.line} value={x.line} className="bg-panel">{e.market.binary ? "Yes" : fmtLine(x.line)}{x.prop.alt ? " (alt)" : ""}</option>)}
              </select>
            </Tile>
            <Tile label="Bet">
              <div className="flex rounded-md bg-panel-2 p-0.5">
                {(["over", "under"] as Side[]).map((s) => (
                  <button key={s} onClick={() => setSideOverride(s)} className={cx("rounded px-2 py-0.5 text-[13px] font-semibold", side === s ? (s === "over" ? "bg-up/20 text-up" : "bg-down/20 text-down") : "text-muted hover:text-fg")}>{lean(s)}</button>
                ))}
              </div>
            </Tile>
            <Tile label="Proj">{e.projection != null ? showNum(e.projection) : <span className="text-dim">—</span>}</Tile>
            <Tile label="Fair">{fair != null ? formatOdds(fair, fmt) : <span className="text-dim">—</span>}</Tile>
            <Tile label="Best Price">
              {best ? <span className="flex items-center gap-1.5">{formatOdds(best.odds, fmt)} <BookBadge book={best.book} size="xs" className="text-[12px] font-normal text-muted" /></span> : <span className="text-dim">—</span>}
            </Tile>
            <Tile label="Edge" accent={(best?.edge ?? 0) > 0}>
              <span className={(best?.edge ?? 0) > 0 ? "text-up" : best?.edge != null ? "text-down" : "text-dim"}>{best?.edge != null ? formatPct(best.edge) : "—"}</span>
            </Tile>
            <a href="#matchup" className="flex flex-col items-center justify-center rounded-lg border border-line bg-panel-2/50 px-3" title="Matchup grade">
              <GradeBadge g={e.grade} />
              <span className="mt-0.5 text-[11.5px] font-medium text-muted">Matchup</span>
            </a>
          </div>
        </div>
        {/* market tabs */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-t border-line px-4 py-2.5">
          {markets.map((m) => <Pill key={m.key} active={m.key === marketKey} onClick={() => setQuery(m.key)}>{m.label}</Pill>)}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          {/* ---------- game log chart ---------- */}
          <section className="rounded-xl border border-line bg-panel">
            <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
              <h2 className="text-[15px] font-semibold text-strong">{e.market.label}</h2>
              <span className="text-[13px] text-muted">
                avg <b className="text-fg">{showNum(chartAvg)}</b> · {lean(side)} {e.market.binary ? "" : fmtLine(e.line)} hit <b className={hitColor(hitRate(chartVals, e.line, side).rate)}>{hitRate(chartVals, e.line, side).hits}/{chartVals.length}</b>
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <select value={venue} onChange={(ev) => setVenue(ev.target.value as typeof venue)} className="h-8 rounded-md border border-line bg-panel-2 px-2 text-[12px]">
                  <option value="all">Home & Away</option><option value="home">Home</option><option value="away">Away</option>
                </select>
                {teammates.length > 0 && (
                  <select value={without} onChange={(ev) => setWithout(ev.target.value)} className="h-8 rounded-md border border-line bg-panel-2 px-2 text-[12px]">
                    <option value="">With all teammates</option>
                    {teammates.map((t) => <option key={t.id} value={t.id}>Without {t.name}</option>)}
                  </select>
                )}
                {hasMin && <label className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-panel-2 px-2 text-[12px] text-muted">
                  {sport === "NBA" ? "Min" : "Snaps"} ≥
                  <input type="number" value={minMin || ""} onChange={(ev) => setMinMin(+ev.target.value || 0)} className="w-10 bg-transparent text-fg outline-none" />
                </label>}
              </div>
            </div>
            <div className="px-2 pt-2">
              <GameChart games={chartGames} values={chartVals} line={e.line} teams={slate.teams} side={side} unit={sport === "NBA" ? "min" : "snaps"} />
            </div>
            {/* range bar with hit rates */}
            <div className="grid grid-cols-4 gap-1 border-t border-line p-2 sm:grid-cols-7">
              {RANGES.map(([r, label]) => {
                const v = pick(r).map((i) => allVals[i]);
                const h = hitRate(v, e.line, side);
                return (
                  <button key={r} onClick={() => setRange(r)} className={cx("rounded-lg px-2 py-1.5 text-center transition", range === r ? "bg-panel-2 ring-1 ring-line-2" : "hover:bg-panel-2/60")}>
                    <div className={cx("text-[12px] font-semibold", range === r ? "text-fg" : "text-muted")}>{label}</div>
                    <div className={cx("text-[13px] font-bold tabular-nums", hitColor(h.rate))}>{h.rate != null ? `${Math.round(h.rate * 100)}%` : "—"}</div>
                    <div className="text-[10px] tabular-nums text-dim">{h.n ? `${h.hits}/${h.n}` : "no games"}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* ---------- odds ---------- */}
          <section className="overflow-hidden rounded-xl border border-line bg-panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-[15px] font-semibold text-strong">Odds</h2>
              {e.fair && <span className="text-[12px] text-muted">Fair @ {fmtLine(e.line)}: Over <b className="text-fg">{formatOdds(e.fair.over, fmt)}</b> · Under <b className="text-fg">{formatOdds(e.fair.under, fmt)}</b></span>}
            </div>
            <table className="w-full text-[14px]">
              <thead className="text-[12px] font-medium text-muted">
                <tr className="border-b border-line">
                  <SortTh label="Book" {...bookSp("book")} align="left" className="px-4 py-2 text-left font-semibold" />
                  <SortTh label="Line" {...bookSp("line")} className="px-2 text-center font-semibold" />
                  <SortTh label={lean("over")} {...bookSp("over")} className={cx("px-2 text-center font-semibold", isOver && "text-up")} />
                  <SortTh label={lean("under")} {...bookSp("under")} className={cx("px-2 text-center font-semibold", !isOver && "text-down")} />
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {sortBooks(mainRows).map(bookRow)}
                {otherRows.length > 0 && (
                  <tr>
                    <td colSpan={5} className="p-0">
                      <button onClick={() => setShowOther(!showOther)} aria-expanded={showOther} className="h-10 w-full text-[13px] font-semibold text-muted hover:bg-panel-2 hover:text-fg">{showOther ? "Hide other lines" : `Other lines (${otherRows.length})`}</button>
                    </td>
                  </tr>
                )}
                {showOther && sortBooks(otherRows).map(bookRow)}
              </tbody>
            </table>
          </section>

          {/* ---------- simulator ---------- */}
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="text-[15px] font-semibold text-strong">Simulation</h2>
              {e.projection != null && <span className="text-[13px] text-muted">Projection <b className="text-fg">{e.market.binary ? `${(e.projection * 100).toFixed(1)}%` : e.projection.toFixed(2)}</b></span>}
              {(() => {
                const args = { name: player.name, pos: player.pos, values: projections[player.id]?.values, market: e.market.key, line: e.line, over: e.best.over?.odds, under: e.best.under?.odds };
                const href = sport === "NBA" ? simulatorHref(args) : nflSimulatorHref(args);
                return href ? <Link href={href} className="rounded-md border border-line px-2 py-1 text-[12px] font-semibold text-pos hover:border-pos">Open in simulator ↗</Link> : null;
              })()}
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
        </div>

        {/* ---------- matchup ---------- */}
        <aside id="matchup" className="space-y-4">
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center gap-3">
              <TeamLogo team={e.opp} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{e.opp.name}</div>
                <div className="text-[12px] text-muted">{e.opp.record}{e.opp.confRank ? ` · #${e.opp.confRank} in ${e.opp.conference}` : ""}</div>
              </div>
              <div className="flex gap-1">
                {e.opp.recent?.map((r, i) => <span key={i} className={cx("flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold", r === "W" ? "bg-pos/20 text-pos" : "bg-neg/20 text-neg")}>{r}</span>)}
              </div>
            </div>
          </section>
          {sport === "NFL" && <ModelPanel name={player.name} team={team.abbr} pos={player.pos} opp={e.opp.abbr} />}
          <DefensePanel sport={sport} slate={slate} opp={e.opp} pos={player.pos} market={e.market} line={e.line} fmt={fmt} />
        </aside>
      </div>
      {history && <LineHistory sport={sport} propId={e.prop.id} book={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function Tile({ label, children, accent }: { label: string; children: React.ReactNode; accent?: boolean }) {
  return (
    <div className={cx("flex min-w-[78px] flex-col justify-center rounded-lg border px-3 py-1.5", accent ? "border-up/40 bg-up/5" : "border-line bg-panel-2/50")}>
      <div className="text-[11.5px] font-medium text-muted">{label}</div>
      <div className="text-[17px] font-bold tabular-nums">{children}</div>
    </div>
  );
}

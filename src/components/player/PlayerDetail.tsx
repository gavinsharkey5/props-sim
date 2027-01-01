"use client";
import { EXCHANGE_FEE, fullMoney, isOldPrice, moneyOn, priceAge, tooThin } from "@/lib/bookPrice";
import { useNow } from "@/lib/useNow";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import { dvpRankFor, marketSeries, hitRate, type Side } from "@/lib/evaluate";
import { groupOf, marketOrder } from "@/lib/markets";
import { SPORTS, type GameLog, type Sport } from "@/lib/types";
import { ord } from "@/lib/model/lookup";
import { americanToProb, formatOdds, formatPct } from "@/lib/odds";
import GameChart, { type Matchup } from "./GameChart";
import { espnGameHref } from "@/lib/espnGame";
import { mergeCareer, useCareer } from "@/lib/career";
import SimHistogram from "./SimHistogram";
import LineHistory from "./LineHistory";
import PlayerLog from "./PlayerLog";
import MinutesCard from "./MinutesCard";
import UsageCard, { Check } from "./UsageCard";
import { MINUTES } from "@/lib/minutes";
import { passShare, usageKind, withUsageTabs } from "@/lib/usage";
import { useUsage } from "@/lib/useUsage";
import { STARTS_WAITING, onlyStarts, useStarts } from "@/lib/starts";
import TeammateFilter, { type Mates } from "./TeammateFilter";
import { together, useMateGames } from "@/lib/teammates";
import DefensePanel from "./DefensePanel";
import ModelPanel from "../model/ModelPanel";
import { simulatorHref } from "@/lib/nbaSim/link";
import { nflSimulatorHref } from "@/lib/nflSim/link";
import BookMoney from "../BookMoney";
import { POLY } from "@/lib/polymarket";
import Unverified from "../Unverified";
import FitRow from "../FitRow";
import { BookBadge, CHIP, Headshot, TeamLogo, cx, edgeTint, fmtGameTime, fmtLine, gradeTint } from "../ui";
import { IAltLadder, IChart, IChevron, IChevronDown, IMainHouse, IShare, IStar } from "../icons";
import { SortTh, oddsKey, sortControl, sortRows, type SortState } from "../sortable";

/** Tab order: passing, rushing, receiving, touchdowns. Receivers and tight ends start with receiving. */

type Range = "l5" | "l10" | "l20" | "l30" | "season" | "last" | "h2h";

/** Which bet the player screen is on. */
export interface PlayerSpot { id: string; market?: string; line?: number; side?: Side }

/** `popup`: shown over another page, which keeps the market and line here instead of in the address bar. */
export default function PlayerDetail({ popup, onSpot }: { popup?: PlayerSpot; onSpot?: (s: PlayerSpot) => void }) {
  const params = useParams<{ id: string }>();
  const id = popup?.id ?? params.id;
  const query = useSearchParams();
  const search = popup ? new URLSearchParams(Object.entries({ market: popup.market, line: popup.line, side: popup.side }).flatMap(([k, v]) => (v == null ? [] : [[k, String(v)]]))) : query;
  const router = useRouter();
  const app = useApp();
  const minLiquidity = app.edgePrefs.minLiquidity ?? 10;
  const now = useNow();
  const idSport = id.split("-")[0] as Sport;
  const sport: Sport = SPORTS.includes(idSport) ? idSport : app.sport;
  useEffect(() => { if (sport !== app.sport) app.setSport(sport); }, [sport]); // eslint-disable-line react-hooks/exhaustive-deps
  const { slate, odds, evals, loading, projections, hasProjections } = useEvaluated(sport);
  const [bookSort, setBookSort] = useState<SortState>({ key: null, dir: -1 });

  const [range, setRange] = useState<Range>("l10");
  const [venue, setVenue] = useState<"all" | "home" | "away">("all");
  const [mates, setMates] = useState<Mates>({}); // teammates the games are filtered by
  const [minMin, setMinMin] = useState(0);
  const [behind, setBehind] = useState(false); // draws his team's passing yards behind his receiving yards
  const [startsOnly, setStartsOnly] = useState(false); // quarterbacks: only games he started
  const [sideOverride, setSideOverride] = useState<Side | null>(null);
  const [tile, setTile] = useState<"edge" | "fair">("edge"); // what the first tile shows
  const [pickedBook, setPickedBook] = useState<string | null>(null); // book shown in the price tile; null = the best price
  const [showOther, setShowOther] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const [overrideText, setOverrideText] = useState("");
  const fmt = app.settings.oddsFormat;

  // First TD is left out: it has no projection and no game history to show
  const mine = useMemo(() => evals.filter((e) => e.player.id === id && e.market.key !== "first_td"), [evals, id]);
  const markets = useMemo(() => Array.from(new Map(mine.filter((e) => !e.prop.alt).map((e) => [e.market.key, e.market])).values())
    .sort((a, b) => marketOrder(a.key, mine[0].player.pos) - marketOrder(b.key, mine[0].player.pos)), [mine]);
  const marketKey = search.get("market") && markets.some((m) => m.key === search.get("market")) ? search.get("market")! : markets[0]?.key;
  const floor = marketKey && groupOf(marketKey) === "defense" ? app.edgePrefs.defThreshold ?? 20 : app.edgePrefs.threshold;
  const onMinutes = sport === "NBA" && search.get("market") === MINUTES; // a tab with no bet: his minutes this season
  const onUsage = sport === "NFL" ? usageKind(search.get("market")) : null; // the NFL ones: his snaps and targets
  const usage = useUsage(id, sport === "NFL");
  const lines = mine.filter((e) => e.market.key === marketKey).sort((a, b) => a.line - b.line);
  const main = lines.find((e) => !e.prop.alt) ?? lines[0];
  const lineParam = search.get("line");
  const sideParam = search.get("side");
  const from = search.get("from"); // the page whose player link opened this one
  const backTo = from === "build" ? ["/parlays", "Parlay Build"] : from === "paper" ? ["/paper", "Paper Trades"] : null;
  const back = backTo && (
    <Link href={backTo[0]} scroll={false} className="mb-3 inline-flex h-10 items-center gap-1.5 rounded-lg bg-panel pl-2.5 pr-4 text-[14px] font-semibold text-fg hover:bg-panel-2"><IChevron className="h-4 w-4 rotate-180 text-muted" /> Back to {backTo[1]}</Link>
  );
  const e = lines.find((x) => String(x.line) === lineParam) ?? main;

  const career = useCareer(sport, id, e?.opp.id);
  const starts = useStarts(id, sport === "NFL" && slate?.players[id]?.pos === "QB");
  const mateGames = useMateGames(sport, Object.keys(mates), e?.opp.id, slate?.logs);
  useEffect(() => { setMates({}); setStartsOnly(false); }, [id]);

  // phones: the market tabs scroll sideways, so bring the chosen one into view
  const tabs = useRef<HTMLDivElement>(null);
  const ready = !loading && !!e;
  useEffect(() => {
    const box = tabs.current, on = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (box && on) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - 40;
  }, [marketKey, onMinutes, onUsage, ready]);

  useEffect(() => { setSideOverride(null); setOverrideText(""); setShowOther(false); setPickedBook(null); }, [id, marketKey, e?.line]);

  if (loading || !slate) return <div className="p-8 text-muted">Loading…</div>;
  const player = slate.players[id];
  const wanted = search.get("market");
  // no props today, or a paper bet's market isn't posted today: his games alone, on the bet that was clicked
  if (!player || !e || (from === "paper" && wanted && wanted !== marketKey && !onMinutes && !onUsage)) return (
    <PlayerLog key={id} sport={sport} id={id} back={back} market={wanted} line={lineParam} side={sideParam === "under" ? "under" : "over"}
      empty={player ? <>No props posted for {player.name}.</> : <>Player not found on today&apos;s {sport} slate. <Link className="text-pos" href="/props">Back to Props</Link></>} />
  );

  const side: Side = sideOverride ?? (sideParam === "over" || sideParam === "under" ? sideParam : e.side);
  const isOver = side === "over";
  const team = slate.teams[player.teamId];
  const { logs, older } = mergeCareer(slate.logs[id] ?? [], career?.games ?? []);
  const allVals = marketSeries(logs, e.market);
  // sports without ESPN game logs we trust for who played (CFB) don't get the filter
  const mins = (pid: string) => { const l = (slate.logs[pid] ?? []).slice(-10); return l.reduce((a, g) => a + (g.minutes ?? 0), 0) / Math.max(1, l.length); };
  const teammates = Object.values(slate.players).filter((p) => p.teamId === player.teamId && p.id !== id && slate.logs[p.id]?.length).sort((a, b) => mins(b.id) - mins(a.id));
  const cs = slate.currentSeason;

  // filters apply to every range so the hit rates on the range bar match the chart
  // a teammate whose games haven't loaded isn't filtered on; the note under the chart says so
  const passes = (g: GameLog) => (!startsOnly || !starts || starts.dates.includes(g.date)) && (venue === "all" || g.home === (venue === "home"))
    && Object.entries(mates).every(([mid, m]) => { const mate = mateGames[mid]; return !mate || together(g, player.teamId, mate, player.teamId, cs - 1, cs) === m.how; });
  let base = logs.flatMap((g, i) => (passes(g) ? [i] : []));
  const filterNote = [...Object.entries(mates).flatMap(([mid, m]) => (mateGames[mid] ? [] : [mateGames[mid] === null ? `${m.name}'s games couldn't be loaded, so they aren't filtered.` : `Loading ${m.name}'s games…`])), ...(startsOnly && starts && onlyStarts(logs, starts).waiting ? [STARTS_WAITING] : [])].join(" ");
  const hasMin = logs.some((g) => g.minutes != null); // snaps aren't known for every sport
  if (minMin && hasMin && !onMinutes) base = base.filter((i) => (logs[i].minutes ?? -1) >= minMin);
  const recent = base.filter((i) => !older.has(logs[i])); // older games are only loaded against this opponent
  const pick = (r: Range) => {
    const cur = recent.filter((i) => logs[i].season === cs);
    switch (r) {
      case "season": return cur;
      case "last": return recent.filter((i) => logs[i].season === cs - 1);
      case "h2h": return base.filter((i) => logs[i].oppId === e.opp.id);
      default: return recent.slice(-({ l5: 5, l10: 10, l20: 20, l30: 30 } as Record<string, number>)[r]);
    }
  };
  const RANGES: [Range, string][] = [["l5", "Last 5"], ["l10", "Last 10"], ["l20", "Last 20"], ["l30", "Last 30"], ["season", "Season"], ["last", "Last Yr"], ["h2h", `vs ${e.opp.abbr}`]];
  const idx = pick(range);
  const chartGames = idx.map((i) => logs[i]);
  const chartVals = idx.map((i) => allVals[i]);
  const canShare = sport === "NFL" && marketKey === "rec_yds" && !!usage?.some((g) => g.passYds);
  const behindNow = canShare && behind ? passShare(chartGames, chartVals, usage!, (v) => (isOver ? v > e.line : v < e.line)) : null;
  // ranks are this season's, so last season's games get no color
  const chartMatchups = chartGames.map((g): Matchup => {
    const rank = g.season === cs ? dvpRankFor(slate, g.oppId, player.pos, e.market) : null;
    if (rank == null) return null;
    const soft = (rank - 1) / Math.max(1, slate.dvpTeams - 1);
    return { favor: isOver ? soft : 1 - soft, note: `#${rank} of ${slate.dvpTeams} vs ${player.pos} (1 = toughest)` };
  });
  const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  const chartAvg = avg(chartVals);
  // say so when the career history isn't all there
  const careerNote = career === undefined ? "Loading older games…"
    : career === null ? "Older games couldn't be loaded, so this shows this season and last. Reload to try again."
    : career.missing.length ? `Some seasons couldn't be loaded (${career.missing.join(", ")}). Reload to try again.` : "";
  const showNum = (v: number | null | undefined) => (v == null ? "—" : e.market.binary ? `${Math.round(v * 100)}%` : v.toFixed(1));

  // price/edge on the chosen side at this line
  const atLine = e.books.filter((b) => b.line === e.line);
  const sidePrices = atLine
    .filter((b) => !tooThin(b, side, minLiquidity))
    .map((b) => ({ book: b.book, odds: isOver ? b.over : b.under, edge: isOver ? b.edgeOver : b.edgeUnder }))
    .filter((b): b is { book: string; odds: number; edge: number | undefined } => b.odds != null)
    .sort((a, b) => b.odds - a.odds);
  const at = Math.max(0, sidePrices.findIndex((b) => b.book === pickedBook)); // a book that pulls its price falls back to the best
  const shown = sidePrices[at];
  const step = (by: number) => { const i = (at + by + sidePrices.length) % sidePrices.length; setPickedBook(i ? sidePrices[i].book : null); };
  const fair = e.fair ? (isOver ? e.fair.over : e.fair.under) : null;
  const watchOn = app.watchlist.includes(e.watchKey);
  const tabKey = onMinutes ? MINUTES : onUsage ?? marketKey;
  const setQuery = (m: string, l?: number) => popup ? onSpot?.({ id, market: m, line: l }) : router.replace(`/player/${id}?market=${m}${l != null ? `&line=${l}` : ""}${backTo ? `&from=${from}` : ""}`, { scroll: false });
  const bookSp = sortControl(bookSort, setBookSort, ["book"]);
  const sortedBooks = [...e.books].sort((a, b) => Math.abs(a.line - e.line) - Math.abs(b.line - e.line) || (isOver ? (b.over ?? -9999) - (a.over ?? -9999) : (b.under ?? -9999) - (a.under ?? -9999)));
  // one row per book, at its line closest to this one; its other lines go in a collapsed list
  const mainRows: typeof sortedBooks = [], otherRows: typeof sortedBooks = [];
  for (const b of sortedBooks) (mainRows.some((x) => x.book === b.book) ? otherRows : mainRows).push(b);
  const lean = (s: Side) => (e.market.binary ? (s === "over" ? "Yes" : "No") : s === "over" ? "Over" : "Under");

  const sortBooks = (rows: typeof sortedBooks) => sortRows(rows, { book: (b) => b.book, line: (b) => b.line, over: (b) => oddsKey(b.over), under: (b) => oddsKey(b.under) }, bookSort);
  const hasHistory = !!odds?.meta?.lineHistory;
  const bookRow = (b: (typeof sortedBooks)[number]) => {
    const offLine = b.line !== e.line;
    const money = b[side] != null ? moneyOn(b, side) : null, poly = b.book === POLY && b[side] != null, age = priceAge(b.updated, now);
    const cell = (s: Side, odds: number | null | undefined, edge: number | null | undefined, isBest: boolean, active: boolean) => (
      <td className={cx("px-2 text-center tabular-nums", !active && "opacity-55")}>
        <span className={cx("text-[14.5px]", isBest ? "font-bold text-strong" : "font-medium text-fg")}>{formatOdds(odds, fmt)}</span>
        <span className={cx("block text-[12.5px] ", (edge ?? 0) > 0 && !tooThin(b, s, minLiquidity) ? "font-semibold text-pos" : "text-dim")}>{odds == null ? "" : tooThin(b, s, minLiquidity) ? `${fullMoney(moneyOn(b, s) ?? 0)} left` : edge != null ? formatPct(edge) : ""}</span>
      </td>
    );
    return (
      <tr key={b.book + b.line} className={cx("h-11 border-t border-line/70", isOldPrice(b.updated, e.game.start, now) && "opacity-50")}>
        <td className="py-1 pl-5 pr-2 max-sm:pr-0">
          <div className="flex items-center gap-x-2 max-sm:flex-col max-sm:items-start">
            <BookBadge book={b.book} size="md" className="text-[14px]!" />
            {(age || money != null || EXCHANGE_FEE[b.book]) && <span className="whitespace-nowrap text-[11.5px] tabular-nums text-dim max-sm:text-[10.5px]" title={`How long ago this price was checked, and the money available at it${EXCHANGE_FEE[b.book] ? ". The site adds the fee, so it looks a little worse than in the app" : ""}`}>{age}{(money != null || poly) && <>{age && " · "}<BookMoney e={e} book={b.book} line={b.line} side={side} odds={b[side]} money={money} className="text-[length:inherit]!" /></>}{EXCHANGE_FEE[b.book] && `${age || money != null || poly ? " · " : ""}after fees`}</span>}
          </div>
        </td>
        {!e.market.binary && <td className={cx("px-2 text-center tabular-nums", offLine ? "font-semibold text-warn" : "text-muted")} title={offLine ? "This book has a different line" : undefined}>{fmtLine(b.line)}</td>}
        {cell("over", b.over, b.edgeOver, !offLine && e.best.over?.odds === b.over, isOver)}
        {cell("under", b.under, b.edgeUnder, !offLine && e.best.under?.odds === b.under, !isOver)}
        {hasHistory && <td className="w-10 pr-3 text-right">
          <button onClick={() => setHistory(b.book)} className="rounded-md p-1.5 text-dim hover:bg-panel-2 hover:text-fg" title="Line history" aria-label="Line history"><IChart /></button>
        </td>}
      </tr>
    );
  };
  const shownHit = hitRate(chartVals, e.line, side);
  const edge = shown?.edge ?? null;
  const l10Vals = pick("l10").map((i) => allVals[i]), l10 = hitRate(l10Vals, e.line, side);
  const noEdge = !e.fair && e.projection == null;
  const bestPrice = shown ? <span className={cx("flex min-w-0 max-w-full items-center justify-center gap-x-2 max-sm:gap-x-1", noEdge ? "text-[20px]" : "text-[20px] sm:text-[28px]")}>{formatOdds(shown.odds, fmt)}<BookBadge book={shown.book} size="sm" className="text-[13px]! font-medium text-muted max-sm:gap-1! max-sm:text-[11.5px]!" /></span> : "—";
  const simArgs = { name: player.name, pos: player.pos, values: projections[player.id]?.values, market: e.market.key, line: e.line, over: e.best.over?.odds, under: e.best.under?.odds };
  const simHref = sport === "NBA" ? simulatorHref(simArgs) : nflSimulatorHref(simArgs);

  // under the games on a large monitor, under the matchup everywhere else, so neither side leaves a hole
  const simulation = (cls: string) => (e.model || hasProjections) && ( // nothing to simulate without projections
    <section className={cx("min-w-0 rounded-xl bg-panel p-5", cls)}>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-[16px] font-semibold text-strong">Simulation</h2>
        {simHref && <Link href={simHref} className="text-[13px] font-medium text-muted hover:text-fg hover:underline">Open in Simulator</Link>}
        {e.model && !e.market.binary && (
          <form className="ml-auto flex items-center gap-2 text-[13px]" onSubmit={(ev) => { ev.preventDefault(); const v = parseFloat(overrideText); app.setOverride(e.watchKey, isFinite(v) ? v : null); }}>
            <label className="flex items-center gap-2 text-muted">Your Projection
              <input inputMode="decimal" value={overrideText} onChange={(ev) => setOverrideText(ev.target.value)} placeholder={e.projection?.toFixed(2)} className="h-9 w-20 rounded-lg border border-line bg-bg px-2.5 text-fg outline-none placeholder:text-dim focus:border-muted" />
            </label>
            <button className="h-9 rounded-lg border border-line px-3 font-medium text-fg hover:bg-panel-2">Set</button>
            {app.overrides[e.watchKey] != null && <button type="button" onClick={() => app.setOverride(e.watchKey, null)} className="h-9 px-1 font-medium text-muted hover:text-fg">Clear</button>}
          </form>
        )}
      </div>
      {e.model ? <SimHistogram model={e.model} line={e.line} binary={e.market.binary} /> : (
        <p className="py-6 text-center text-[14px] text-muted">
          {e.market.model.type === "none" ? "This market has no projection model (odds only)." : <>No projection for this player. <Link href="/projections" className="font-medium text-fg underline underline-offset-2">Upload Projections</Link> to see the simulated distribution, fair odds and edge.</>}
        </p>
      )}
    </section>
  );

  // ---------- the bet ----------
  const picker = (
        <div className="flex items-center gap-2 rounded-xl bg-panel p-4 max-sm:p-2">
          <div role="radiogroup" aria-label="Side" className="flex rounded-lg bg-bg p-1 max-sm:flex-1">
            {(["over", "under"] as Side[]).map((s) => (
              <button key={s} role="radio" aria-checked={side === s} onClick={() => { setSideOverride(s); setPickedBook(null); }} className={cx("h-9 rounded-md px-4 text-[14px] font-semibold max-sm:flex-1", side === s ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>{lean(s)}</button>
            ))}
          </div>
          {!e.market.binary && (
            // the closed picker is drawn here because a native option can only hold text; the real select sits on top, invisible
            <div className="relative h-11 rounded-lg bg-bg focus-within:ring-2 focus-within:ring-inset focus-within:ring-line-2 max-sm:flex-1" title={e.prop.alt ? "Alt line" : "Main line"}>
              <div aria-hidden className="flex h-full items-center gap-2 px-3 text-[17px] font-bold tabular-nums text-strong">
                {fmtLine(e.line)}
                {e.prop.alt ? <IAltLadder className="h-4 w-4 text-muted" /> : <IMainHouse className="h-4 w-4 text-muted" />}
                <IChevronDown className="ml-auto h-4 w-4 text-muted" />
              </div>
              <select aria-label="Line" value={e.line} onChange={(ev) => setQuery(e.market.key, +ev.target.value)} className="absolute inset-0 h-full w-full cursor-pointer text-[17px] opacity-0">
                {lines.map((x) => <option key={x.line} value={x.line} className="bg-panel text-fg">{fmtLine(x.line)}{x.prop.alt ? " (alt)" : ""}</option>)}
              </select>
            </div>
          )}
        </div>
  );
  const grade = (cls: string) => <a href="#matchup" onClick={popup && ((ev) => { ev.preventDefault(); document.getElementById("matchup")?.scrollIntoView({ block: "start" }); })} title="Defense, recent form and history combined, A to F" className={cx(CHIP, cls, gradeTint(e.grade))}>{e.grade}</a>;
  const matchTile = <Stat label={side === e.side ? "Matchup" : `${lean(e.side)} Matchup`}>{grade("text-[16px]")}</Stat>;
  const edgeToggle = (fairWord: string) => (
      <span role="radiogroup" aria-label="Show Edge or Fair Odds" className="inline-flex rounded bg-bg p-px text-[10.5px] font-semibold leading-none">
        {([["edge", "Edge"], ["fair", fairWord]] as const).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={tile === k} onClick={() => setTile(k)} className={cx("relative h-4 rounded-[3px] px-1.5 after:absolute after:-inset-y-2 after:inset-x-0", tile === k ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>{l}</button>
        ))}
      </span>
  );
  const edgeText = tile === "fair" ? (fair != null ? formatOdds(fair, fmt) : "—") : edge != null ? formatPct(edge) : "—";
  const edgeTile = (
    <Stat big className="min-[106rem]:flex-1" label={<>
      {edgeToggle("Fair Odds")}
      {/* under the number, so the toggle stays centered */}
      {tile === "edge" && <Unverified e={e} className="absolute inset-x-0 bottom-1 text-[10.5px] leading-none" />}
    </>}>
      {/* both are colored by the edge: green when the best price beats the fair odds by enough */}
      <span className={cx("inline-block rounded-lg text-[26px] font-bold leading-9 tracking-[-0.02em] sm:text-[30px] sm:leading-10", edge != null && "px-2", edgeTint(edge, floor))}>{edgeText}</span>
    </Stat>
  );
  // the middle keeps its width so the arrows stay put while you click through
  const arrow = "relative flex h-4 w-4 items-center justify-center rounded-[3px] bg-bg text-muted after:absolute after:-inset-2 hover:text-fg";
  const priceLabel = (cls: string) => sidePrices.length < 2 ? "Best Price" : (
      <span role="group" aria-label="Book" className={cx("inline-flex items-center", cls)}>
        <button type="button" onClick={() => step(-1)} className={arrow} aria-label="Better price" title="Better Price"><IChevron className="h-3 w-3 rotate-180" /></button>
        <span aria-live="polite" className={cx("tabular-nums", cls.includes("gap-1.5") && "min-w-[72px]")}>{at ? `${ord(at + 1)} of ${sidePrices.length}` : "Best Price"}</span>
        <button type="button" onClick={() => step(1)} className={arrow} aria-label="Next best price" title="Next Best Price"><IChevron className="h-3 w-3" /></button>
      </span>
  );
  const priceTile = <Stat big={!noEdge} label={priceLabel("gap-1.5")}>{bestPrice}</Stat>;
  const projText = e.projection != null ? e.market.binary ? showNum(e.projection) : e.projection.toFixed(2) : "—";
  const projTile = <Stat label="Projection">{projText}</Stat>;
  const l10Tile = <Stat className="min-[106rem]:flex-1" label="Last 10"><span className={cx((l10.rate ?? 0) >= 0.6 && "text-pos")}>{l10.n ? `${l10.hits}/${l10.n}` : "—"}</span></Stat>;
  // same columns as the cards below (COLS), so each tile's edges line up with the card under it
  const bet = (
    <section aria-label="This Bet" className={cx("mt-4 grid gap-4 max-sm:hidden", COLS)}>
      <div className="grid min-w-0 grid-cols-2 gap-4 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] min-[106rem]:contents">
        <div className="contents min-[106rem]:flex min-[106rem]:min-w-0 min-[106rem]:gap-4">{picker}{noEdge ? l10Tile : edgeTile}</div>
        {priceTile}
      </div>
      <div className={cx("grid min-w-0 gap-4", noEdge ? "grid-cols-3 max-sm:gap-2" : "grid-cols-2")}>
        {noEdge ? <>
        <Stat label={<span title="The chance this price implies, with the book's cut included">Implied Chance</span>}>{shown ? `${Math.round(americanToProb(shown.odds) * 100)}%` : "—"}</Stat>
        <Stat label="Last 10 Avg">{showNum(avg(l10Vals))}</Stat>
        </> : projTile}
        {matchTile}
      </div>
    </section>
  );
  // phones: the picker and the same numbers in one short card, so the bars show without scrolling
  const slimBet = (
    <section aria-label="This Bet" className="mt-2 rounded-xl bg-panel sm:hidden">
      {picker}
      <div className={cx("grid divide-x divide-line pb-2.5 has-[.unverified]:pb-4", noEdge ? "grid-cols-[1.45fr_1fr_1fr_1fr]" : "grid-cols-[1.3fr_1.4fr_1fr_1fr]")}>
        {!noEdge && <SlimStat label={edgeToggle("Fair")}>
          <span className={cx("rounded-md text-[15px] leading-6 tracking-[-0.03em]", edge != null && "px-1", edgeTint(edge, floor))}>{edgeText}</span>
          {tile === "edge" && <Unverified e={e} className="unverified absolute inset-x-0 top-full mt-0.5 text-[9px] leading-none" />}
        </SlimStat>}
        <SlimStat label={priceLabel("justify-between gap-1 w-full px-1.5")}>{shown ? <span className="flex items-center gap-1.5">{formatOdds(shown.odds, fmt)}<BookBadge book={shown.book} iconOnly /><span className="sr-only">{shown.book}</span></span> : "—"}</SlimStat>
        {noEdge ? <>
        <SlimStat label={<span title="The chance this price implies, with the book's cut included">Implied</span>}>{shown ? `${Math.round(americanToProb(shown.odds) * 100)}%` : "—"}</SlimStat>
        <SlimStat label="Last 10 Avg">{showNum(avg(l10Vals))}</SlimStat>
        </> : <SlimStat label="Projection">{projText}</SlimStat>}
        <SlimStat label={side === e.side ? "Matchup" : <span className="text-[10px] tracking-tight">{lean(e.side)} Matchup</span>}>{grade("text-[14px] leading-5")}</SlimStat>
      </div>
    </section>
  );
  const gameFilters = <>
    {starts && <Check label="Games Started" title="Only games he started at quarterback" on={startsOnly} set={setStartsOnly} />}
    <select aria-label="Home or away" value={venue} onChange={(ev) => setVenue(ev.target.value as typeof venue)} className={FIELD}>
      <option value="all">Home & Away</option><option value="home">Home</option><option value="away">Away</option>
    </select>
    {sport !== "CFB" && <TeammateFilter sport={sport} player={player} today={teammates} value={mates} onChange={setMates} className={FIELD} />}
  </>;
  const hitTitle = <h2 className="whitespace-nowrap text-[16px] font-semibold text-strong">Hit {shownHit.hits} of {chartVals.length}</h2>;
  const hitNote = <p className="mt-0.5 text-[13px] text-muted">{e.market.binary ? `${side === "over" ? "" : "No "}${e.market.label}` : `${lean(side)} ${fmtLine(e.line)} ${e.market.label}`} · Avg {showNum(chartAvg)}{behindNow?.share != null && ` · ${Math.round(behindNow.share * 100)}% Share`}</p>;
  const filterBar = <>
              {canShare && <Check label="Team Pass Yds" title="Show his team's passing yards behind each bar" on={behind} set={setBehind} />}
              {gameFilters}
              {hasMin && <label className={cx(FIELD, "flex items-center gap-1.5 whitespace-nowrap text-muted")}>
                {sport === "NBA" ? "Min" : "Snaps"} ≥
                <input type="number" value={minMin || ""} placeholder="0" onChange={(ev) => setMinMin(+ev.target.value || 0)} className="w-10 bg-transparent text-fg outline-none placeholder:text-dim" />
              </label>}
  </>;
  const games = (
        <section className="min-w-0 rounded-xl bg-panel">
          <div className="px-4 pt-3 sm:hidden"><FitRow className="items-baseline justify-between gap-3 [&>p]:whitespace-nowrap">{hitTitle}{hitNote}</FitRow></div>
          <div className="relative flex flex-wrap items-start justify-between gap-3 px-5 pt-5 max-sm:hidden">
            <div>{hitTitle}{hitNote}</div>
            <div className="flex flex-wrap items-center gap-2">{filterBar}</div>
          </div>
          <div className="px-3 pt-3 max-sm:pt-1">
            <GameChart games={chartGames} values={behindNow?.values ?? chartVals} inner={behindNow?.inner} line={e.line} teams={slate.teams} side={side} unit={sport === "NBA" ? "min" : "snaps"} matchups={chartMatchups} years={range === "h2h"} short />
            {behindNow && <p className="mt-2 px-2 text-[12px] text-dim">Behind = Team Pass Yds · Green = {`${lean(side)} ${fmtLine(e.line)}`}</p>}
            {range === "h2h" && careerNote && <p role="status" className="mt-2 px-2 text-[12px] text-dim">{careerNote}</p>}
            {filterNote && <p role="status" className="mt-2 px-2 text-[12px] text-dim">{filterNote}</p>}
            {chartMatchups.some(Boolean) && (
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 text-[12px] text-dim">
                {lean(side)}: Hard <span aria-hidden className="h-1.5 w-20 rounded-full bg-gradient-to-r from-neg via-warn to-pos" /> Easy
                {chartMatchups.some((m) => !m) && <span>· No Color = No Rank</span>}
              </p>
            )}
          </div>
          <div role="radiogroup" aria-label="Games" className="grid grid-cols-4 gap-1 p-3 sm:grid-cols-7">
            {RANGES.map(([r, label]) => {
              const h = hitRate(pick(r).map((i) => allVals[i]), e.line, side);
              return (
                <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cx("rounded-lg px-1 py-2 text-center", range === r ? "bg-panel-2" : "hover:bg-panel-2/60")}>
                  <div className={cx("whitespace-nowrap text-[12.5px]", range === r ? "font-semibold text-strong" : "text-muted")}>
                    {r === "h2h" ? <span role="img" aria-label={label} title={`vs ${e.opp.name}`} className="inline-flex items-center gap-1 align-top">vs <TeamLogo team={e.opp} size={18} /></span> : label}
                  </div>
                  <div className={cx("mt-0.5 text-[16px] font-bold tabular-nums", h.rate == null ? "text-dim" : h.rate >= 0.6 ? "text-pos" : "text-fg")}>{h.rate != null ? `${Math.round(h.rate * 100)}%` : "—"}</div>
                  <div className="text-[11.5px] tabular-nums text-dim">{h.n ? `${h.hits}/${h.n}` : "No Games"}</div>
                </button>
              );
            })}
          </div>
          <div className="relative px-3 pb-3 sm:hidden"><FitRow className="items-center gap-2 *:shrink-0">{filterBar}</FitRow></div>
        </section>
  );
  const books = (
        <section className="@container min-w-0 overflow-hidden rounded-xl bg-panel xl:col-start-1 xl:row-start-2 min-[106rem]:col-start-2 min-[106rem]:row-start-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pb-3 pt-5">
            <h2 className="text-[16px] font-semibold text-strong">Odds</h2>
            {e.fair && <span className="text-[13px] text-muted">Fair {lean("over")} <b className="text-fg">{formatOdds(e.fair.over, fmt)}</b> · {lean("under")} <b className="text-fg">{formatOdds(e.fair.under, fmt)}</b></span>}
          </div>
          <table className="w-full text-[14px]">
            <thead className="text-[12.5px] text-dim">
              <tr>
                <SortTh quiet label="Book" {...bookSp("book")} align="left" className="pb-2 pl-5 pr-2 text-left font-medium" />
                {!e.market.binary && <SortTh quiet label="Line" {...bookSp("line")} align="center" className="px-2 pb-2 text-center font-medium" />}
                <SortTh quiet label={lean("over")} {...bookSp("over")} align="center" className={cx("px-2 pb-2 text-center font-medium", isOver && "text-fg")} />
                <SortTh quiet label={lean("under")} {...bookSp("under")} align="center" className={cx("px-2 pb-2 text-center font-medium", !isOver && "text-fg")} />
                {hasHistory && <th className="w-10" />}
              </tr>
            </thead>
            <tbody>
              {sortBooks(mainRows).map(bookRow)}
              {otherRows.length > 0 && (
                <tr className="border-t border-line/70">
                  <td colSpan={5} className="p-0">
                    <button onClick={() => setShowOther(!showOther)} aria-expanded={showOther} className="h-11 w-full text-[13px] font-semibold text-muted hover:bg-panel-2 hover:text-fg">{showOther ? "Hide Other Lines" : `Other Lines (${otherRows.length})`}</button>
                  </td>
                </tr>
              )}
              {showOther && sortBooks(otherRows).map(bookRow)}
            </tbody>
          </table>
        </section>
  );
  const mastersheet = sport === "NFL" && <ModelPanel name={player.name} team={team.abbr} pos={player.pos} opp={e.opp.abbr} teams={[team, e.opp]} />;
  const defense = <DefensePanel sport={sport} slate={slate} opp={e.opp} pos={player.pos} market={e.market} line={e.line} side={side} fmt={fmt} />;

  const watchButton = <button onClick={() => app.toggleWatch(e.watchKey)} aria-pressed={watchOn} className="shrink-0 rounded-md p-1.5 hover:bg-panel-2" aria-label="Watch" title="Watchlist"><IStar className={cx("h-[18px] w-[18px]", watchOn ? "text-warn" : "text-dim")} filled={watchOn} /></button>;
  const shareButton = <button onClick={() => navigator.clipboard?.writeText(popup ? `${window.location.origin}/player/${id}?${search}` : window.location.href)} className="shrink-0 rounded-md p-1.5 text-dim hover:bg-panel-2 hover:text-fg" aria-label="Copy link" title="Copy link"><IShare className="h-[18px] w-[18px]" /></button>;

  return (
    <div className="pb-6 pt-2">
      {back}
      {/* ---------- who and which market: one card ---------- */}
      <div className="overflow-hidden rounded-xl bg-panel">
      <header className="flex items-center gap-3.5 px-3 py-2.5 sm:hidden">
        <div className="relative shrink-0 rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${team.color}` }}>
          <Headshot name={player.name} color={team.color} size={48} src={player.headshot} />
          <span className="absolute -bottom-1 -right-1.5 flex rounded-full bg-bg p-0.5"><TeamLogo team={team} size={20} /></span>
        </div>
        <div className="min-w-0 flex-1">
          <FitRow className="items-center"><h1 className="whitespace-nowrap text-[20px] font-bold leading-7 tracking-[-0.02em] text-strong">{player.name}</h1></FitRow>
          <FitRow className="items-center gap-1.5 whitespace-nowrap text-[13px] leading-5 text-muted">
            <span>{player.pos} · {e.game.homeId === team.id ? "vs" : "at"}</span>
            <TeamLogo team={e.opp} size={18} />
            <a href={espnGameHref(sport, e.game.start, e.opp.id)} target="_blank" rel="noopener noreferrer" aria-label={`${e.opp.name}, ${fmtGameTime(e.game.start)}, open on ESPN`}>{fmtGameTime(e.game.start)}</a>
          </FitRow>
        </div>
        <div className="flex shrink-0 items-center">{watchButton}{shareButton}</div>
      </header>
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4 px-5 py-4 max-sm:hidden">
        <div className="flex min-w-0 items-center gap-5 max-sm:w-full max-sm:gap-4">
        <div className="relative shrink-0 rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${team.color}` }}>
          <Headshot name={player.name} color={team.color} size={72} src={player.headshot} />
          <span className="absolute -bottom-1 -right-1.5 flex rounded-full bg-bg p-0.5"><TeamLogo team={team} size={24} /></span>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <h1 className="mr-1.5 min-w-0 text-[26px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">{player.name}</h1>
            {watchButton}{shareButton}
          </div>
          <p className="mt-1 text-[14px] text-muted">
            {[player.pos, team.name].filter(Boolean).join(" · ")}
          </p>
        </div>
        </div>
        <div className="flex items-center gap-3 max-sm:w-full xl:border-l xl:border-line xl:pl-5">
          <span className="text-[13px] text-dim">{e.game.homeId === team.id ? "vs" : "at"}</span>
          <TeamLogo team={e.opp} size={36} />
          <div className="min-w-0 max-sm:flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[15px] font-semibold text-strong">{e.opp.name}</span>
              {e.opp.record && <span className="whitespace-nowrap text-[13px] text-muted">{e.opp.record}{e.opp.confRank ? <span className="max-sm:hidden"> · #{e.opp.confRank} in {e.opp.conference}</span> : ""}</span>}
            </div>
            <a href={espnGameHref(sport, e.game.start, e.opp.id)} target="_blank" rel="noopener noreferrer" title="Open on ESPN" className="mt-0.5 block w-fit whitespace-nowrap text-[13px] text-muted hover:text-fg hover:underline">{fmtGameTime(e.game.start)}</a>
          </div>
          {!!e.opp.recent?.length && (
            <div className="flex gap-1 max-sm:hidden sm:ml-2" title="Last five games">
              {e.opp.recent.map((r, i) => <span key={i} className={cx("flex h-6 w-6 items-center justify-center rounded-md bg-panel-2 text-[11.5px] font-bold", r === "W" ? "text-strong" : "text-dim")}>{r}</span>)}
            </div>
          )}
        </div>
      </header>

      <div ref={tabs} role="tablist" aria-label="Market" className="no-scrollbar flex gap-x-1 overflow-x-auto border-t border-line px-2 sm:flex-wrap">
        {(sport === "NFL" ? withUsageTabs(markets, player.pos) : sport === "NBA" ? [...markets, { key: MINUTES, label: "Minutes" }] : markets).map((m) => (
          <button key={m.key} role="tab" aria-selected={m.key === tabKey} onClick={() => setQuery(m.key)}
            className={cx("h-11 shrink-0 whitespace-nowrap border-b-2 px-3 text-[14px] font-semibold", m.key === tabKey ? "border-strong text-strong" : "border-transparent text-muted hover:text-fg")}>{m.label}</button>
        ))}
      </div>

      </div>
      {onUsage ? (
        <div className="mt-4"><UsageCard key={`${id} ${onUsage}`} kind={onUsage} games={usage?.filter(passes)} all={usage} season={cs} teams={slate.teams} opp={e.opp} filters={gameFilters} note={filterNote} /></div>
      ) : onMinutes ? (
        <div className="mt-4"><MinutesCard key={id} games={recent.map((i) => logs[i])} allGames={slate.logs[id] ?? []} season={cs} teams={slate.teams} opp={e.opp} projected={projections[id]?.minutes} filters={gameFilters} note={filterNote} /></div>
      ) : <>
      {slimBet}{bet}

      {/* laptop: games and odds beside the matchup and simulation. Large monitor: odds get their own column. */}
      <div className={cx("mt-4 grid items-start gap-4 max-sm:mt-2 xl:grid-rows-[auto_1fr] min-[106rem]:grid-rows-1", COLS)}>
        <div className="grid min-w-0 gap-4">{games}{simulation("hidden min-[106rem]:block")}</div>
        {books}
        <aside id="matchup" className="min-w-0 scroll-mt-40 grid gap-4 lg:scroll-mt-20 xl:col-start-2 xl:row-span-2 xl:row-start-1 min-[106rem]:col-start-3 min-[106rem]:row-span-1">{mastersheet}{defense}{simulation("min-[106rem]:hidden")}</aside>
      </div>
      </>}
      {history && <LineHistory sport={sport} propId={e.prop.id} book={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

/** The page's columns, shared by the bet row and the cards under it. */
const COLS = "xl:grid-cols-[minmax(0,1fr)_400px] min-[106rem]:grid-cols-[minmax(0,1.5fr)_minmax(440px,1fr)_420px]";
const FIELD = "h-9 rounded-lg bg-panel-2 px-2.5 text-[13px] font-medium text-fg outline-none";

function Stat({ label, big, className, children }: { label: React.ReactNode; big?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={cx("relative min-w-0 rounded-xl bg-panel px-1 pb-4 pt-2.5 text-center sm:px-2", className)}>
      <div className="flex h-5 items-center justify-center whitespace-nowrap text-[13px] text-muted">{label}</div>
      <div className={cx("mt-2.5 flex items-center justify-center font-bold tabular-nums text-strong", big ? "h-10 text-[28px]" : "h-10 text-[20px]")}>{children}</div>
    </div>
  );
}

/** One number in the phone card: a small label over it. */
function SlimStat({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative min-w-0 text-center">
      <div className="flex h-4 items-center justify-center whitespace-nowrap text-[11px] text-muted">{label}</div>
      <div className="mt-0.5 flex h-6 items-center justify-center text-[16px] font-bold tabular-nums text-strong">{children}</div>
    </div>
  );
}

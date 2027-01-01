"use client";
import { EXCHANGE_FEE, isOldPrice, moneyOn, priceAge, shortMoney } from "@/lib/bookPrice";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { activeFilterCount, applyFilters } from "@/lib/filter";
import { withoutEdgeFilters } from "@/lib/recent";
import { isParlayMarket, isCardMarket, marketsFor, MARKET_BY_KEY, MARKET_GROUPS } from "@/lib/markets";
import { BOOKS, BOOK_BY_KEY } from "@/lib/types";
import { formatOdds, formatPct, type OddsFormat } from "@/lib/odds";
import type { EvalBook, EvalProp } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import { useProjections } from "@/lib/useProjections";
import ProjectionPicker from "./ProjectionPicker";
import GameStrip from "./GameStrip";
import DataStatus from "./DataStatus";
import PlaysList from "./PlaysList";
import PlayerView from "./PlayerView";
import { parlayBuildOpen } from "./ParlayBoard";
import { FiltersButton, MarketMenu, PlayerPhoto, PosMatchup, RowLabel } from "./plays/common";
import Unverified from "./Unverified";
import { BookBadge, Liquidity, cx, edgeBg, fmtLine } from "./ui";
import { IChevron, IChevronDown, IDownload, ISearch, IArrowDown, IArrowUp } from "./icons";
import { SportTitleLogo } from "./shell/nav";

type Row =
  | { kind: "group"; market: string; count: number }
  | { kind: "prop"; e: EvalProp; alts: EvalProp[] }
  | { kind: "alt"; e: EvalProp };

type SortCol = "player" | "proj" | "edge" | string;

/** Which page is showing: a Bet page, or the Odds Grid. */
export type BoardKey = "plays" | "player" | "ladders" | "td" | "parlays" | "odds";

export default function GridView({ page, slate, evals }: { page: BoardKey; slate: SlateBase; evals: EvalProp[] }) {
  const app = useApp();
  const { isDefault } = useProjections(app.sport);
  const { sport, grid, setGrid, filters: savedFilters, selectedGames, settings, setSettings, market } = app;
  const changed = useData((s) => s.changed);
  const clearUpdates = useData((s) => s.clearUpdates);
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ col: SortCol; dir: 1 | -1 }>({ col: "edge", dir: -1 });
  const [menu, setMenu] = useState<null | "books" | "more">(null);
  const fmt = settings.oddsFormat;

  const priced = useMemo(() => evals.some((e) => e.fair), [evals]); // something has fair odds: projections are loaded
  const showEdge = grid.showEdge && priced;
  const filters = useMemo(() => (priced ? savedFilters : withoutEdgeFilters(savedFilters)), [priced, savedFilters]);
  const cardsOnly = page === "player" && !grid.pvUnverified; // Player Cards starts with the main NFL markets
  const onParlays = page === "parlays";
  const buildOpen = onParlays && (!priced || parlayBuildOpen(grid, sport));
  const tabsOnly = buildOpen && sport !== "NBA"; // football's Build has a tab for every market, so it needs no market menu
  const allMarkets = useMemo(() => marketsFor(sport).filter((m) => (!cardsOnly || isCardMarket(sport, m.key)) && (!onParlays || isParlayMarket(sport, m.key)) && evals.some((e) => e.market.key === m.key)), [sport, evals, cardsOnly, onParlays]);
  // default: one market at a time (Points first), like Unabated's market sections
  const betTypes = useMemo(() => {
    const avail = new Set(allMarkets.map((m) => m.key));
    const chosen = grid.betTypes.filter((k) => avail.has(k));
    if (chosen.length) return chosen;
    if (market !== "all" && avail.has(market)) return [market];
    return allMarkets.length ? [allMarkets[0].key] : [];
  }, [grid.betTypes, market, allMarkets]);

  const gridSport = useApp((st) => st.sport);
  const hiddenCols = grid.hiddenBooksBy?.[gridSport] ?? grid.hiddenBooks; // per sport
  const setHiddenCols = (list: string[]) => setGrid({ hiddenBooksBy: { ...grid.hiddenBooksBy, [gridSport]: list } });
  const bookCols = useMemo(() => {
    const order = grid.bookOrder.length ? [...grid.bookOrder, ...BOOKS.map((b) => b.key).filter((k) => !grid.bookOrder.includes(k))] : BOOKS.map((b) => b.key);
    const present = new Set(evals.flatMap((e) => e.books.map((b) => b.book)));
    return order.filter((k) => BOOK_BY_KEY[k] && !hiddenCols.includes(k) && (present.size === 0 || present.has(k)));
  }, [grid.bookOrder, hiddenCols, evals]);

  // Player view: every market for each player (ignores the Market dropdown)
  // main lines go through every filter; alt rungs only through game/team/position/search, so each
  // market's full ladder (e.g. 199.5 / 224.5 / 249.5 ... passing yards) reaches the side panel
  const atdMode = page === "td" && sport !== "NBA";
  // Player / Ladders tabs keep their own bet types (default: every market)
  const pvTypes = useMemo(() => {
    const avail = new Set(allMarkets.map((m) => m.key));
    const chosen = tabsOnly ? [] : (grid.pvBetTypes ?? []).filter((k) => avail.has(k)); // a market picked on another page would hide tabs here
    return chosen.length ? chosen : allMarkets.map((m) => m.key);
  }, [grid.pvBetTypes, allMarkets, tabsOnly]);
  const playerEvals = useMemo(() => {
    const keep = (e: EvalProp) => {
      if (grid.phase === "pregame" && e.game.status !== "pregame") return false;
      if (grid.phase === "live" && e.game.status !== "live") return false;
      if (q && !e.player.name.toLowerCase().includes(q.toLowerCase()) && !e.team.abbr.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    };
    const mains = applyFilters(evals, filters, "all", selectedGames).filter(keep);
    const alts = evals.filter((e) => e.prop.alt && keep(e)
      && (!selectedGames.length || selectedGames.includes(e.game.id))
      && (!filters.team || e.team.id === filters.team) && (!filters.position || e.player.pos === filters.position));
    const all = [...mains, ...alts];
    return atdMode ? all : all.filter((e) => pvTypes.includes(e.market.key)); // ATD Allocation only looks at Anytime TD
  }, [evals, filters, selectedGames, grid.phase, q, pvTypes, atdMode]);
  // the parlay builder prices your picked legs from here, so the market, game and search filters can't drop them
  const boardEvals = useMemo(() => evals.filter((e) => grid.phase !== "pregame" || e.game.status === "pregame"), [evals, grid.phase]);
  /** Who a name search in the parlay builder can find: every game, in the markets shown. */
  const searchEvals = useMemo(() => (buildOpen ? boardEvals.filter((e) => pvTypes.includes(e.market.key)) : []), [buildOpen, boardEvals, pvTypes]);
  const rows: Row[] = useMemo(() => {
    const filtered = applyFilters(evals, filters, "all", selectedGames, { includeAlts: true }).filter((e) => {
      if (!betTypes.includes(e.market.key)) return false;
      if (grid.phase === "pregame" && e.game.status !== "pregame") return false;
      if (grid.phase === "live" && e.game.status !== "live") return false;
      if (q && !e.player.name.toLowerCase().includes(q.toLowerCase()) && !e.team.abbr.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
    const altsBy = new Map<string, EvalProp[]>();
    const mains: EvalProp[] = [];
    for (const e of filtered) {
      if (e.prop.alt) {
        const k = e.watchKey;
        if (!altsBy.has(k)) altsBy.set(k, []);
        altsBy.get(k)!.push(e);
      } else mains.push(e);
    }
    const sortVal = (e: EvalProp): number | string | null => {
      switch (sort.col) {
        case "player": return e.player.name;
        case "proj": return e.projection ?? null;
        case "edge": return (grid.oddsFull ? e.bestEdge : e.sideEdge)?.edge ?? null; // Compact shows the leaning side's edge
        default: {
          const b = e.books.find((x) => x.book === sort.col && x.line === e.line);
          if (!b) return null;
          const ed = Math.max(b.edgeOver ?? -9, b.edgeUnder ?? -9);
          return ed > -9 ? ed : b.over;
        }
      }
    };
    const out: Row[] = [];
    for (const mk of betTypes) {
      const list = mains.filter((e) => e.market.key === mk);
      if (!list.length) continue;
      list.sort((a, b) => {
        const va = sortVal(a), vb = sortVal(b);
        if (va == null && vb == null) return a.player.name.localeCompare(b.player.name);
        if (va == null) return 1;
        if (vb == null) return -1;
        if (typeof va === "string") return va.localeCompare(vb as string) * sort.dir;
        return ((va as number) - (vb as number)) * sort.dir;
      });
      if (betTypes.length > 1) { // one market is already named in the heading
        out.push({ kind: "group", market: mk, count: list.length });
        if (grid.collapsed.includes(mk)) continue;
      }
      for (const e of list) {
        const alts = (altsBy.get(e.watchKey) ?? []).sort((a, b) => a.line - b.line);
        out.push({ kind: "prop", e, alts });
        if (expanded.has(e.prop.id)) for (const a of alts) out.push({ kind: "alt", e: a });
      }
    }
    return out;
  }, [evals, filters, selectedGames, betTypes, grid.phase, grid.collapsed, grid.oddsFull, q, sort, expanded]);

  const parentRef = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: (i) => (rows[i].kind === "group" ? 34 : 50), overscan: 12 });
  const items = v.getVirtualItems();
  const padTop = items.length ? items[0].start : 0;
  const padBottom = items.length ? v.getTotalSize() - items[items.length - 1].end : 0;
  // Best Line is archived (open it with /odds?layout=best)
  const [archivedBest] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("layout") === "best");
  const layout = page !== "odds" ? page : archivedBest ? "best" : grid.oddsFull ? "full" : "compact";
  const isPV = layout === "player" || layout === "ladders" || layout === "plays" || layout === "td" || layout === "parlays";
  const curTypes = isPV ? pvTypes : betTypes;
  // groups of markets present today, plus any leftover market in "Other"
  const groups = useMemo(() => {
    const avail = new Set(allMarkets.map((m) => m.key));
    const gs = MARKET_GROUPS[sport === "NBA" ? "NBA" : "FB"].map((g) => ({ label: g.label, keys: g.keys.filter((k) => avail.has(k)) })).filter((g) => g.keys.length);
    const used = new Set(gs.flatMap((g) => g.keys));
    const rest = allMarkets.map((m) => m.key).filter((k) => !used.has(k));
    return rest.length ? [...gs, { label: "Other", keys: rest }] : gs;
  }, [allMarkets, sport]);
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));
  const curGroup = groups.find((g) => g.keys.length > 1 && sameSet(g.keys, curTypes));
  const curSingle = curTypes.length === allMarkets.length ? "all" : curGroup ? `g:${curGroup.label}` : curTypes.length === 1 ? curTypes[0] : "custom";
  const setTypes = (list: string[]) => { setGrid(isPV ? { pvBetTypes: list.length === allMarkets.length ? [] : list } : { betTypes: list }); /* empty = all, so "all" on Player Cards doesn't narrow Plays */ app.set({ market: "all" }); };
  const colCount = (layout === "best" ? 7 : layout === "compact" ? 6 + bookCols.length : 4 + bookCols.length) - (priced ? 0 : layout === "full" ? 2 : 3); // no Proj, Edge or Fair without projections

  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const toggleSort = (col: SortCol) => setSort((s) => ({ col, dir: s.col === col ? (-s.dir as 1 | -1) : col === "player" ? 1 : -1 }));
  const SortIcon = ({ col }: { col: SortCol }) => (sort.col === col ? (sort.dir === 1 ? <IArrowUp className="h-3 w-3" /> : <IArrowDown className="h-3 w-3" />) : null);

  const exportGrid = async (type: "csv" | "xlsx") => {
    const XLSX = await import("xlsx");
    const data = rows.filter((r): r is Extract<Row, { kind: "prop" | "alt" }> => r.kind !== "group").map(({ e }) => {
      const rec: Record<string, string | number> = {
        Market: e.market.label, Player: e.player.name, Team: e.team.abbr, Opp: e.opp.abbr, Start: e.game.start, Line: e.line, Alt: e.prop.alt ? "Y" : "",
        Projection: e.projection != null ? +e.projection.toFixed(2) : "",
        "Fair Over": e.fair ? Math.round(e.fair.over) : "", "Fair Under": e.fair ? Math.round(e.fair.under) : "",
        "Best Over": e.best.over ? `${e.best.over.odds} ${BOOK_BY_KEY[e.best.over.book].name}` : "", "Best Under": e.best.under ? `${e.best.under.odds} ${BOOK_BY_KEY[e.best.under.book].name}` : "",
        "Best Edge %": e.bestEdge ? +(e.bestEdge.edge * 100).toFixed(2) : "", "Best Edge Side": e.bestEdge ? `${e.bestEdge.side} ${BOOK_BY_KEY[e.bestEdge.book].name}` : "",
      };
      for (const k of bookCols) {
        const b = e.books.find((x) => x.book === k);
        rec[`${BOOK_BY_KEY[k].name} Line`] = b?.line ?? "";
        rec[`${BOOK_BY_KEY[k].name} Over`] = b?.over ?? "";
        rec[`${BOOK_BY_KEY[k].name} Under`] = b?.under ?? "";
      }
      return rec;
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Props");
    XLSX.writeFile(wb, `buildmybetslip-${sport.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.${type}`, { bookType: type });
  };

  const ctl = "flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-panel px-3 text-[13px] text-muted transition-colors hover:border-muted/50 hover:text-fg";
  const seg = "flex h-9 shrink-0 items-center rounded-lg border border-line bg-panel p-0.5 text-[13px]";
  const segBtn = (on: boolean) => cx("flex h-full items-center rounded-md px-3 transition-colors", on ? "bg-panel-2 font-semibold text-strong" : "text-muted hover:text-fg");
  const nFilters = activeFilterCount(filters);
  const nChanged = Object.keys(changed).length;


  const pickMarket = (v: string) => setTypes(v === "all" ? allMarkets.map((m) => m.key) : v.startsWith("g:") ? groups.find((g) => `g:${g.label}` === v)?.keys ?? [] : v === "custom" ? curTypes : [v]);
  const marketOptions = (
          <>
            <option value="all">All Markets</option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.keys.length > 1 && <option value={`g:${g.label}`}>All {g.label}</option>}
                {g.keys.map((k) => <option key={k} value={k}>{layout === "parlays" && k === "anytime_td" ? "ATD" : MARKET_BY_KEY[k].label}</option>)}
              </optgroup>
            ))}
            {curSingle === "custom" && <option value="custom">Custom ({curTypes.length})</option>}
          </>
  );
  const marketSelect = (
          <select value={curSingle} onChange={(e) => pickMarket(e.target.value)} aria-label="Market" className="min-w-0 max-w-[11rem] truncate bg-transparent pr-1 font-semibold text-fg outline-none">{marketOptions}</select>
  );
  const search = (
        <div className="bar-search relative min-w-0 flex-1 sm:w-64 sm:min-w-40 sm:flex-none sm:shrink">
          <ISearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dim" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players, teams…" className="h-9 w-full rounded-lg border border-line bg-panel pl-8 pr-3 text-[13px] text-fg outline-none placeholder:text-dim focus:border-pos/60" />
        </div>
  );
  const bar = layout === "plays" || layout === "player" || layout === "ladders" || layout === "parlays"; // pages with a one-line toolbar
  const hasSets = app.projectionSets.some((x) => x.sport === sport && !x.sample);
  const filesOnly = layout === "plays"; // the rest of this menu is for the Props table, so on Plays it only stands in for the file menu where that doesn't fit
  const pageMenu = (!filesOnly || hasSets) && (
          <div className={cx("relative", filesOnly && "bar-only2")}>
            <button className={cx(ctl, "px-3 font-bold text-fg")} onClick={() => setMenu(menu === "more" ? null : "more")} title={filesOnly ? "Projections" : "Projections, export, odds format, updates"} aria-label={filesOnly ? "Projections menu" : "Page menu"}>⋯{!filesOnly && nChanged > 0 && <span className="h-1.5 w-1.5 rounded-full bg-warn" />}</button>
            {menu === "more" && (
              <Menu onClose={() => setMenu(null)} right>
                {page !== "odds" && (
                  <div className={cx("px-2 pb-2.5 [&_select]:w-[124px]", !filesOnly && "mb-2 border-b border-line", bar ? "bar-only2" : "sm:hidden", !hasSets && "max-sm:hidden!" /* phones have no Upload here, so nothing to show without files */)}>
                    <div className="pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-dim">Projections</div>
                    <ProjectionPicker toolbar noPhoneUpload />
                  </div>
                )}
                {!filesOnly && <>
                <div className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-dim">Odds Format</div>
                <div className="mb-1 flex gap-1 px-2">
                  {(["american", "decimal", "implied"] as OddsFormat[]).map((f) => (
                    <button key={f} onClick={() => setSettings({ oddsFormat: f })} className={cx("flex-1 rounded-md border px-2 py-1 text-xs", fmt === f ? "border-pos/50 bg-pos/10 font-semibold text-pos" : "border-line text-muted hover:text-fg")}>{f === "american" ? "US" : f === "decimal" ? "Dec" : "%"}</button>
                  ))}
                </div>
                {priced && <button onClick={() => setGrid({ showEdge: !grid.showEdge })} className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2">Show Edge % in Cells <span className={grid.showEdge ? "text-pos" : "text-dim"}>{grid.showEdge ? "On" : "Off"}</span></button>}
                <button onClick={() => { clearUpdates(); setMenu(null); }} className="block w-full rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2">Clear updates{nChanged ? ` (${nChanged})` : ""}</button>
                <div className="my-1 border-t border-line" />
                <button onClick={() => { exportGrid("csv"); setMenu(null); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2"><IDownload className="h-3.5 w-3.5 text-dim" /> Export CSV</button>
                <button onClick={() => { exportGrid("xlsx"); setMenu(null); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2"><IDownload className="h-3.5 w-3.5 text-dim" /> Export XLSX</button>
                </>}
              </Menu>
            )}
          </div>
  );
  const notice = nFilters > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
          <span>{filters.team && slate.teams[filters.team] && nFilters === 1 ? `Showing ${slate.teams[filters.team].name} only.` : `${nFilters} filter${nFilters > 1 ? "s" : ""} from Props also apply here.`}</span>
          <button onClick={app.resetFilters} className="font-semibold underline">Clear</button>
        </div>
  );
  const typeList = (
    <>
              <label className="flex items-center gap-2 rounded border-b border-line px-2 py-1.5 text-xs font-semibold text-fg hover:bg-panel-2">
                <input type="checkbox" className="accent-[var(--color-fg)]" checked={curTypes.length === allMarkets.length} onChange={() => setTypes(curTypes.length === allMarkets.length ? [allMarkets[0]?.key].filter(Boolean) as string[] : allMarkets.map((m) => m.key))} />
                All markets
              </label>
              {groups.map((g) => {
                const on = g.keys.filter((k) => curTypes.includes(k)).length;
                return (
                  <div key={g.label} className="py-0.5">
                    <label className="flex items-center gap-2 rounded px-2 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted hover:bg-panel-2">
                      <input type="checkbox" className="accent-[var(--color-fg)]" checked={on === g.keys.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < g.keys.length; }}
                        onChange={() => { const next = on === g.keys.length ? curTypes.filter((k) => !g.keys.includes(k)) : [...new Set([...curTypes, ...g.keys])]; if (next.length) setTypes(next); }} />
                      {g.label}
                    </label>
                    {g.keys.map((k) => (
                      <label key={k} className="flex items-center gap-2 rounded py-1 pl-6 pr-2 text-xs hover:bg-panel-2">
                        <input type="checkbox" className="accent-[var(--color-fg)]" checked={curTypes.includes(k)} onChange={() => { const next = curTypes.includes(k) ? curTypes.filter((x) => x !== k) : [...curTypes, k]; if (next.length) setTypes(next); }} />
                        {MARKET_BY_KEY[k].label}
                      </label>
                    ))}
                  </div>
                );
              })}
    </>
  );
  const phase = (
          <div className={seg}>
            {(["pregame", "both", "live"] as const).map((p) => (
              <button key={p} onClick={() => setGrid({ phase: p })} className={cx(segBtn(grid.phase === p), "capitalize")}>{p}</button>
            ))}
          </div>
  );

  if (layout === "plays" || layout === "player" || layout === "ladders" || layout === "td" || layout === "parlays") {
    const uploadShown = isDefault && (layout !== "plays" || priced); // these pages have their own Upload until a file is in use
    const chrome = {
      priced, slate, notice, search, searching: !!q.trim(), clearSearch: () => setQ(""),
      tools: <>{(!uploadShown || hasSets) && <span className={layout === "plays" && priced ? "inline-flex" : "hidden sm:inline-flex"}><ProjectionPicker toolbar bar={bar} prominent={layout === "plays" && priced} fileOnly={uploadShown} /></span>}{pageMenu}</>,
      filterCount: (grid.phase !== "pregame" ? 1 : 0),
      phoneMarket: atdMode || tabsOnly ? undefined : <MarketMenu groups={groups.map((g) => ({ label: g.label, markets: g.keys.map((k) => ({ key: k, label: MARKET_BY_KEY[k].label })) }))} picked={curTypes.length === allMarkets.length ? [] : curTypes} onChange={(list) => setTypes(list.length ? list : allMarkets.map((m) => m.key))} />,
      filters: <div className="flex min-h-9 items-center justify-between gap-4 text-[13.5px] text-muted"><RowLabel label="Games" info="Games that haven't started, are live now, or both." /> {phase}</div>,
    };
    return layout === "plays" ? <PlaysList evals={playerEvals} fmt={fmt} {...chrome} /> : <PlayerView evals={playerEvals} boardEvals={boardEvals} searchEvals={searchEvals} fmt={fmt} mode={layout} chrome={chrome} />;
  }

  const nProps = evals.length ? new Set(rows.flatMap((x) => (x.kind === "prop" ? [x.e.prop.id] : []))).size : 0;
  const hiddenGroups = rows.reduce((n, x) => n + (x.kind === "group" && grid.collapsed.includes(x.market) ? x.count : 0), 0);
  const total = nProps + hiddenGroups;
  const soft = "flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted";
  const th = "border-b border-line bg-bg px-2.5 py-2.5 font-medium";

  return (
    <div className="pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> {total.toLocaleString("en-US")} {total === 1 ? "Prop" : "Props"}</h1>
        </div>
        <DataStatus sport={sport} />
      </div>

      <div className="mt-4"><GameStrip slate={slate} bare /></div>
      {notice && <div className="mt-4">{notice}</div>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex max-sm:basis-full sm:contents">{search}</div>{/* phones: a row of its own, or it shrinks to one letter */}
        <label className={cx(soft, "max-sm:grow max-sm:[&_select]:max-w-none max-sm:[&_select]:grow")}>Market {marketSelect}</label>
        {layout !== "best" && (
          <div className="relative">
            <button aria-expanded={menu === "books"} title="Choose and reorder the book columns" className={cx(soft, "hover:bg-panel-2")} onClick={() => setMenu(menu === "books" ? null : "books")}>Books <b className="font-semibold text-fg">{bookCols.length}</b> <IChevronDown className="h-3 w-3 text-dim" /></button>
          {menu === "books" && (
            <Menu onClose={() => setMenu(null)}>
              {(grid.bookOrder.length ? [...grid.bookOrder, ...BOOKS.map((b) => b.key).filter((k) => !grid.bookOrder.includes(k))] : BOOKS.map((b) => b.key)).map((k, i, arr) => (
                <div key={k} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-panel-2">
                  <input type="checkbox" className="accent-[var(--color-fg)]" checked={!hiddenCols.includes(k)} onChange={() => setHiddenCols(hiddenCols.includes(k) ? hiddenCols.filter((x) => x !== k) : [...hiddenCols, k])} />
                  <BookBadge book={k} className="flex-1" />
                  <button disabled={i === 0} className="px-1 text-muted disabled:opacity-30" onClick={() => { const a = [...arr]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setGrid({ bookOrder: a }); }}>↑</button>
                  <button disabled={i === arr.length - 1} className="px-1 text-muted disabled:opacity-30" onClick={() => { const a = [...arr]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setGrid({ bookOrder: a }); }}>↓</button>
                </div>
              ))}
            </Menu>
          )}
          </div>
        )}
        <FiltersButton count={(grid.phase !== "pregame" ? 1 : 0) + (curSingle === "custom" ? 1 : 0)}>
          <details className="text-[13.5px] text-muted"><summary className="flex min-h-9 cursor-pointer items-center justify-between"><RowLabel label="Choose several markets" info="Show more than one type of bet at once." /> <b className="font-semibold text-fg">{curTypes.length} of {allMarkets.length}</b></summary><div className="max-h-56 overflow-y-auto rounded-lg border border-line bg-bg p-1.5">{typeList}</div></details>
          <div className="flex min-h-9 items-center justify-between gap-4 text-[13.5px] text-muted"><RowLabel label="Games" info="Games that haven't started, are live now, or both." /> {phase}</div>
        </FiltersButton>
        {layout !== "best" && (
          <div role="radiogroup" aria-label="Grid detail" className="flex gap-1">
            {([["compact", "Compact", priced ? "The side your projection leans, one price per book" : "The side that has hit more often lately, one price per book"], ["full", "Full", "Over and under at every book"]] as const).map(([k, l, help]) => (
              <button key={k} role="radio" aria-checked={layout === k} title={help} onClick={() => setGrid({ oddsFull: k === "full" })} className={cx("h-9 rounded-lg px-3 text-[13px] font-semibold", layout === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>{l}</button>
            ))}
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ProjectionPicker toolbar />
          {pageMenu}
        </div>
      </div>

      {/* grid */}
      <div ref={parentRef} className="mt-3 h-[calc(100vh-330px)] min-h-[440px] overflow-auto border-t border-line">
        <table className={cx("w-max min-w-full border-separate border-spacing-0", layout === "full" ? "text-[13px]" : "text-xs")}>
          <thead className="sticky top-0 z-20">
            <tr className="text-left text-[12.5px] text-muted">
              <th className="sticky left-0 z-30 w-44 min-w-44 border-b border-r border-line bg-bg px-2 py-2.5 font-medium sm:w-60 sm:min-w-60 sm:px-3"><button onClick={() => toggleSort("player")} className="flex items-center gap-1">Player <SortIcon col="player" /></button></th>
              {layout !== "full" ? (
                <>
                  {priced && <th className={cx(th, "hidden text-right sm:table-cell")}><button onClick={() => toggleSort("proj")} className="ml-auto flex items-center gap-1">Proj <SortIcon col="proj" /></button></th>}
                  <th className={cx(th, "text-center")}>Bet</th>
                  {priced && <><th className={cx(th, "text-center")}><button onClick={() => toggleSort("edge")} className="mx-auto flex items-center gap-1">Edge <SortIcon col="edge" /></button></th>
                  <th className={cx(th, "text-right")}>Fair</th></>}
                  <th className={cx(th, "text-left", layout === "compact" && "border-r")}>Best Price</th>
                  {layout === "best" && <th className={cx(th, "text-left")}>Other books (best → worst)</th>}
                </>
              ) : (
                <>
                  {priced && <><th className={cx(th, "text-center")}><button onClick={() => toggleSort("proj")} className="flex items-center gap-1">Proj <SortIcon col="proj" /></button></th>
                  <th className={cx(th, "text-center")}><button onClick={() => toggleSort("edge")} className="flex items-center gap-1">Fair <SortIcon col="edge" /></button></th></>}
                  <th className={cx(th, "border-r text-center")}>Best</th>
                </>
              )}
              {layout !== "best" && bookCols.map((k) => (
                <th key={k} className={cx(th, "text-center", layout === "compact" ? "min-w-[92px]" : "min-w-[196px] px-3")}>
                  <button onClick={() => toggleSort(k)} className="inline-flex items-center gap-1"><BookBadge book={k} size="sm" className="font-semibold text-fg" /> <SortIcon col={k} /></button>
                  {EXCHANGE_FEE[k] && <span className="block text-[10.5px] font-normal normal-case leading-tight text-dim">After fees</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {padTop > 0 && <tr><td colSpan={colCount} style={{ height: padTop }} /></tr>}
            {items.map((it) => {
              const r = rows[it.index];
              if (r.kind === "group") {
                const collapsed = grid.collapsed.includes(r.market);
                return (
                  <tr key={`g-${r.market}`} data-index={it.index} ref={v.measureElement}>
                    <td colSpan={colCount} className="border-b border-line bg-bg/60 p-0">
                      <button onClick={() => setGrid({ collapsed: collapsed ? grid.collapsed.filter((x) => x !== r.market) : [...grid.collapsed, r.market] })} className="sticky left-0 flex items-center gap-2 px-3 py-2 text-xs font-semibold">
                        {collapsed ? <IChevron className="h-3.5 w-3.5" /> : <IChevronDown className="h-3.5 w-3.5" />}
                        {MARKET_BY_KEY[r.market].label} <span className="font-normal text-dim">{r.count}</span>
                      </button>
                    </td>
                  </tr>
                );
              }
              const e = r.e;
              const isAlt = r.kind === "alt";
              return (
                <tr key={e.prop.id} data-index={it.index} ref={v.measureElement} className={cx("group", isAlt && "bg-panel/40")}>
                  <td className="sticky left-0 z-10 border-b border-r border-line bg-bg px-2 py-1.5 group-hover:bg-panel sm:px-3">
                    {isAlt ? (
                      <div className="pl-11 text-[12px] text-muted">Alt {fmtLine(e.line)}</div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <PlayerPhoto e={e} size={28} />
                        <div className="min-w-0 flex-1">
                          <Link href={`/player/${e.player.id}?market=${e.market.key}&line=${e.line}`} className="block truncate text-[13.5px] font-semibold text-strong hover:underline">{e.player.name}</Link>
                          <div className="flex gap-1.5 whitespace-nowrap text-[11.5px] text-dim">
                            <PosMatchup e={e} size={15} />
                            {r.kind === "prop" && r.alts.length > 0 && (
                              <button aria-expanded={expanded.has(e.prop.id)} title="Show this player's other lines" onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(e.prop.id)) n.delete(e.prop.id); else n.add(e.prop.id); return n; })} className="shrink-0 font-semibold text-muted underline decoration-dim underline-offset-2 hover:text-fg">
                                {expanded.has(e.prop.id) ? "Hide Alts" : `${r.alts.length} ${r.alts.length === 1 ? "Alt" : "Alts"}`}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </td>
                  {layout !== "full" && <LeanCells priced={priced} e={e} fmt={fmt} layout={layout} bookCols={bookCols} changed={changed} now={now} />}
                  {layout === "full" && <>
                  {priced && <><td className="border-b border-line px-4 text-center font-semibold tabular-nums">
                    {e.projection != null ? (e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(2)) : <span className="text-dim">—</span>}
                  </td>
                  <td className="border-b border-line px-4 text-center tabular-nums">
                    {e.fair ? (
                      <div className="space-y-1 leading-tight">
                        <div>o {formatOdds(e.fair.over, fmt)}</div>
                        <div className="text-muted">u {formatOdds(e.fair.under, fmt)}</div>
                        <Unverified e={e} className="block text-[11px]" />
                      </div>
                    ) : <span className="text-dim">—</span>}
                  </td></>}
                  <td className="whitespace-nowrap border-b border-r border-line px-4 text-center tabular-nums">
                    <div className="space-y-1 leading-tight">
                      <div>{e.best.over ? <>{formatOdds(e.best.over.odds, fmt)} <BookBadge book={e.best.over.book} size="xs" className="text-dim" /> <Liquidity money={e.best.over.money} /></> : "—"}</div>
                      <div className="text-muted">{e.best.under ? <>{formatOdds(e.best.under.odds, fmt)} <BookBadge book={e.best.under.book} size="xs" className="text-dim" /> <Liquidity money={e.best.under.money} /></> : "—"}</div>
                    </div>
                  </td>
                  {bookCols.map((k) => {
                    const b = e.books.find((x) => x.book === k);
                    const ch = changed[`${e.prop.id}|${k}`];
                    return (
                      <td key={k} className={cx("border-b border-l border-line/50 p-0", ch && "changed", ch && now - ch < 2500 && "flash")}>
                        {b ? <BookCell b={b} e={e} fmt={fmt} showEdge={showEdge} /> : <span className="block text-center text-dim">—</span>}
                      </td>
                    );
                  })}
                  </>}
                </tr>
              );
            })}
            {padBottom > 0 && <tr><td colSpan={colCount} style={{ height: padBottom }} /></tr>}
          </tbody>
        </table>
        {!rows.length && <div className="p-10 text-center text-muted">No props match.</div>}
      </div>
    </div>
  );
}

/** The best price's box: a green outline, so the numbers inside can stay white. */
const BEST_BOX = "outline-2 -outline-offset-2 outline-pos";

function BookCell({ b, e, fmt, showEdge }: { b: EvalBook; e: EvalProp; fmt: OddsFormat; showEdge: boolean }) {
  const isBest = (side: "over" | "under") => (side === "over" ? e.best.over : e.best.under)?.odds === (side === "over" ? b.over : b.under) && b.line === e.line;
  const half = (side: "over" | "under") => {
    const odds = side === "over" ? b.over : b.under;
    const edge = side === "over" ? b.edgeOver : b.edgeUnder;
    if (odds == null) return <div className="px-2 py-0.5 text-dim">—</div>;
    const lbl = e.market.binary ? (side === "over" ? "Y" : "N") : `${side === "over" ? "o" : "u"}${fmtLine(b.line)}`;
    return (
      <div className={cx("grid grid-cols-[48px_1fr_64px] items-center gap-2 px-3 py-1.5", isBest(side) && BEST_BOX)} style={{ background: edgeBg(edge) }}>
        <span className={cx("text-[11px]", b.line !== e.line ? "text-warn" : edge != null && edge > 0 ? "text-fg" : "text-muted")}>{lbl}</span>
        <span className={cx("text-right tabular-nums", isBest(side) ? "font-bold text-strong" : edge != null && edge > 0 ? "font-semibold text-strong" : "font-medium")}>{showEdge ? (edge != null ? formatPct(edge) : "—") : formatOdds(odds, fmt)}</span>
        <span className={cx("text-right text-[12px] tabular-nums", edge != null && edge > 0 ? "font-medium text-fg" : "text-dim")}>{!showEdge && edge != null ? formatPct(edge) : ""}</span>
      </div>
    );
  };
  const money = (["over", "under"] as const).map((s) => { const m = b[s] != null ? moneyOn(b, s) : null; return m == null ? "" : `${e.market.binary ? (s === "over" ? "Y" : "N") : s === "over" ? "o" : "u"} ${shortMoney(m)}`; });
  const now = Date.now(), age = priceAge(b.updated, now);
  return (
    <div className={cx("leading-tight", isOldPrice(b.updated, e.game.start, now) && "opacity-50")} title={age ? `Price from ${age === "now" ? "just now" : `${age} ago`}` : undefined}>
      {half("over")}
      <div className="border-t border-line/40">{half("under")}</div>
      {money.some(Boolean) && <div className="px-3 pb-1 text-right text-[10px] text-dim" title="Money available on each side">{money.filter(Boolean).join(" · ")}</div>}
    </div>
  );
}

function Menu({ children, onClose, right }: { children: React.ReactNode; onClose: () => void; right?: boolean }) {
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className={cx("absolute top-10 z-50 max-h-[70vh] w-64", right ? "right-0" : "left-0", "overflow-y-auto rounded-lg border border-line bg-panel p-1.5 shadow-2xl")}>{children}</div>
    </>
  );
}


/** Compact (A) and Best-line (B) cells: only the side the projection leans, one price per book. */
function LeanCells({ priced, e, fmt, layout, bookCols, changed, now }: { priced: boolean; e: EvalProp; fmt: OddsFormat; layout: "compact" | "best"; bookCols: string[]; changed: Record<string, number>; now: number }) {
  const side = e.side;
  const isOver = side === "over";
  const fair = e.fair ? (isOver ? e.fair.over : e.fair.under) : null;
  const best = isOver ? e.best.over : e.best.under;
  const bestEdge = e.sideEdge?.edge ?? null;
  const priceOf = (b: EvalBook) => (isOver ? b.over : b.under);
  const edgeOf = (b: EvalBook) => (isOver ? b.edgeOver : b.edgeUnder);
  const leanLabel = e.market.binary ? (isOver ? "Yes" : "No") : `${isOver ? "Over" : "Under"} ${fmtLine(e.line)}`;
  const tint = (x: number | null | undefined) => (x == null || x < 0.03 ? undefined : x >= 0.2 ? "rgba(34,197,94,0.35)" : x >= 0.1 ? "rgba(34,197,94,0.2)" : "rgba(34,197,94,0.09)");
  // column order: Proj, Bet, Edge %, Fair, Best price (then books)
  const cells = [
    <td key="proj" className="hidden whitespace-nowrap sm:table-cell border-b border-line px-2 text-right tabular-nums">
      {e.projection == null ? <span className="text-dim">—</span> : (
        <>
          <div className="text-[13px] font-semibold text-fg">{e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(2)}</div>
        </>
      )}
    </td>,
    <td key="bet" className="whitespace-nowrap border-b border-line px-2 text-center">
      <span className="text-[13px] font-medium text-fg">{leanLabel}</span>
      <Unverified e={e} className="block text-[11px] leading-tight" />
      {e.projection != null && <div className="text-[11.5px] tabular-nums text-dim sm:hidden">Proj {e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(2)}</div>}
    </td>,
    <td key="edge" className="whitespace-nowrap border-b border-line px-2 text-center">
      {bestEdge == null ? <span className="text-dim">—</span> : (
        <span className={cx("text-[14px] font-bold tabular-nums", bestEdge > 0 ? "text-pos" : "text-muted")}>{formatPct(bestEdge)}</span>
      )}
    </td>,
    <td key="fair" className="whitespace-nowrap border-b border-line px-2 text-right tabular-nums text-muted">{formatOdds(fair, fmt)}</td>,
    <td key="best" className={cx("whitespace-nowrap border-b border-line px-2", layout === "compact" && "border-r")}>
      {best ? <span className="flex items-center gap-1.5"><b className="text-[14px] tabular-nums text-strong">{formatOdds(best.odds, fmt)}</b><BookBadge book={best.book} size="xs" className="text-muted" /><Liquidity money={best.money} className="ml-auto pl-1" /></span> : <span className="text-dim">—</span>}
    </td>,
  ].filter((c) => priced || !["proj", "edge", "fair"].includes(String(c.key)));
  if (layout === "best") {
    const others = e.books
      .filter((b) => b.line === e.line && priceOf(b) != null && b.book !== best?.book)
      .sort((a, b) => priceOf(b)! - priceOf(a)!);
    cells.push(
      <td key="others" className="border-b border-line px-2 py-1">
        <div className="flex flex-wrap gap-1">
          {others.map((b) => (
            <span key={b.book} className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[11px] tabular-nums" style={{ background: tint(edgeOf(b)) }} title={`${BOOK_BY_KEY[b.book]?.name}: edge ${formatPct(edgeOf(b))}`}>
              <BookBadge book={b.book} size="xs" className="[&>span:last-child]:hidden" />{formatOdds(priceOf(b), fmt)}
            </span>
          ))}
          {!others.length && <span className="text-[11px] text-dim">only book</span>}
        </div>
      </td>,
    );
    return <>{cells}</>;
  }
  for (const k of bookCols) {
    const b = e.books.find((x) => x.book === k && x.line === e.line) ?? e.books.find((x) => x.book === k);
    const price = b ? priceOf(b) : null;
    const ed = b ? edgeOf(b) : null;
    const ch = changed[`${e.prop.id}|${k}`];
    const isBest = !!(best && b && best.book === b.book && b.line === e.line), hot = ed != null && ed >= 0.03; // hot: a green box
    cells.push(
      <td key={k} className={cx("border-b border-line px-2 text-center tabular-nums", isBest && BEST_BOX, ch && "changed", ch && now - ch < 2500 && "flash")} style={{ background: tint(ed) }} title={ed != null ? `Edge ${formatPct(ed)}` : undefined}>
        {price == null ? <span className="text-dim">·</span> : (
          <div className="leading-tight">
            <span className={cx("text-[14px]", isBest ? "font-bold text-strong" : hot ? "font-semibold text-strong" : "text-muted")}>{formatOdds(price, fmt)}</span>
            {b && b.line !== e.line && <div className="text-[11.5px] font-medium text-warn">{isOver ? "o" : "u"}{fmtLine(b.line)}</div>}
            {hot && <div className="text-[12px] font-medium text-fg">{formatPct(ed)}</div>}
          </div>
        )}
      </td>,
    );
  }
  return <>{cells}</>;
}

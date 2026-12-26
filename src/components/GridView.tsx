"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { activeFilterCount, applyFilters } from "@/lib/filter";
import { marketsFor, MARKET_BY_KEY, MARKET_GROUPS } from "@/lib/markets";
import { BOOKS, BOOK_BY_KEY } from "@/lib/types";
import { formatOdds, formatPct, type OddsFormat } from "@/lib/odds";
import type { EvalBook, EvalProp } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import ProjectionPicker from "./ProjectionPicker";
import GameStrip from "./GameStrip";
import DataStatus from "./DataStatus";
import PlaysList from "./PlaysList";
import PlayerView from "./PlayerView";
import { BookBadge, Headshot, cx, edgeBg, fmtDay, fmtLine, fmtTime } from "./ui";
import { IChevron, IChevronDown, IDownload, ISearch, IArrowDown, IArrowUp } from "./icons";

type Row =
  | { kind: "group"; market: string; count: number }
  | { kind: "prop"; e: EvalProp; alts: EvalProp[] }
  | { kind: "alt"; e: EvalProp };

type SortCol = "player" | "time" | "proj" | "edge" | string;

/** Which page is showing: a Bet page, or the Odds Grid. */
export type BoardKey = "plays" | "player" | "ladders" | "td" | "parlays" | "odds";

export default function GridView({ page, slate, evals }: { page: BoardKey; slate: SlateBase; evals: EvalProp[] }) {
  const app = useApp();
  const { sport, grid, setGrid, filters, selectedGames, settings, setSettings, market } = app;
  const changed = useData((s) => s.changed);
  const clearUpdates = useData((s) => s.clearUpdates);
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ col: SortCol; dir: 1 | -1 }>({ col: "edge", dir: -1 });
  const [menu, setMenu] = useState<null | "bets" | "events" | "books" | "more">(null);
  const [more, setMore] = useState(false);
  // Player view renders its own filters (edge, books, odds, ATD, alt lines) into these toolbar slots
  const [mainSlot, setMainSlot] = useState<HTMLElement | null>(null);
  const [moreSlot, setMoreSlot] = useState<HTMLElement | null>(null);
  const fmt = settings.oddsFormat;

  const allMarkets = useMemo(() => marketsFor(sport).filter((m) => evals.some((e) => e.market.key === m.key)), [sport, evals]);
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
    const chosen = (grid.pvBetTypes ?? []).filter((k) => avail.has(k));
    return chosen.length ? chosen : allMarkets.map((m) => m.key);
  }, [grid.pvBetTypes, allMarkets]);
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
        case "time": return e.game.start;
        case "proj": return e.projection ?? null;
        case "edge": return e.bestEdge?.edge ?? null;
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
      out.push({ kind: "group", market: mk, count: list.length });
      if (grid.collapsed.includes(mk)) continue;
      for (const e of list) {
        const alts = (altsBy.get(e.watchKey) ?? []).sort((a, b) => a.line - b.line);
        out.push({ kind: "prop", e, alts });
        if (expanded.has(e.prop.id)) for (const a of alts) out.push({ kind: "alt", e: a });
      }
    }
    return out;
  }, [evals, filters, selectedGames, betTypes, grid.phase, grid.collapsed, q, sort, expanded]);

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
  const setTypes = (list: string[]) => { setGrid(isPV ? { pvBetTypes: list } : { betTypes: list }); app.set({ market: "all" }); };
  const colCount = layout === "best" ? 8 : layout === "compact" ? 7 + bookCols.length : 5 + bookCols.length;

  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const toggleSort = (col: SortCol) => setSort((s) => ({ col, dir: s.col === col ? (-s.dir as 1 | -1) : col === "player" || col === "time" ? 1 : -1 }));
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
    XLSX.writeFile(wb, `betpropsright-${sport.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.${type}`, { bookType: type });
  };

  const ctl = "flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-panel px-3 text-[13px] text-muted transition-colors hover:border-muted/50 hover:text-fg";
  const seg = "flex h-9 shrink-0 items-center rounded-lg border border-line bg-panel p-0.5 text-[13px]";
  const segBtn = (on: boolean) => cx("flex h-full items-center rounded-md px-3 transition-colors", on ? "bg-panel-2 font-semibold text-strong" : "text-muted hover:text-fg");
  const priced = useMemo(() => evals.some((e) => e.fair), [evals]);
  const nFilters = activeFilterCount(filters);
  const nChanged = Object.keys(changed).length;
  const moreCount = (grid.phase !== "pregame" ? 1 : 0) + (selectedGames.length ? 1 : 0) + (!atdMode && curTypes.length !== allMarkets.length ? 1 : 0);

  const marketSelect = (
          <select
            value={curSingle}
            onChange={(e) => { const v = e.target.value; setTypes(v === "all" ? allMarkets.map((m) => m.key) : v.startsWith("g:") ? groups.find((g) => `g:${g.label}` === v)?.keys ?? [] : [v]); }}
            className="max-w-[11rem] truncate bg-transparent pr-1 font-semibold text-fg outline-none"
          >
            <option value="all">All markets</option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.keys.length > 1 && <option value={`g:${g.label}`}>All {g.label}</option>}
                {g.keys.map((k) => <option key={k} value={k}>{MARKET_BY_KEY[k].label}</option>)}
              </optgroup>
            ))}
            {curSingle === "custom" && <option value="custom">Custom ({curTypes.length})</option>}
          </select>
  );
  const search = (
        <div className="relative w-64 min-w-40 shrink">
          <ISearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dim" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players, teams…" className="h-9 w-full rounded-lg border border-line bg-panel pl-8 pr-3 text-[13px] text-fg outline-none placeholder:text-dim focus:border-pos/60" />
        </div>
  );
  const pageMenu = (
          <div className="relative">
            <button className={cx(ctl, "px-3 font-bold text-fg")} onClick={() => setMenu(menu === "more" ? null : "more")} title="Export, odds format, updates">⋯{nChanged > 0 && <span className="h-1.5 w-1.5 rounded-full bg-warn" />}</button>
            {menu === "more" && (
              <Menu onClose={() => setMenu(null)} right>
                <div className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-dim">Odds format</div>
                <div className="mb-1 flex gap-1 px-2">
                  {(["american", "decimal", "implied"] as OddsFormat[]).map((f) => (
                    <button key={f} onClick={() => setSettings({ oddsFormat: f })} className={cx("flex-1 rounded-md border px-2 py-1 text-xs", fmt === f ? "border-pos/50 bg-pos/10 font-semibold text-pos" : "border-line text-muted hover:text-fg")}>{f === "american" ? "US" : f === "decimal" ? "Dec" : "%"}</button>
                  ))}
                </div>
                <button onClick={() => setGrid({ showEdge: !grid.showEdge })} className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2">Show Edge % in cells <span className={grid.showEdge ? "text-pos" : "text-dim"}>{grid.showEdge ? "On" : "Off"}</span></button>
                <button onClick={() => { clearUpdates(); setMenu(null); }} className="block w-full rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2">Clear updates{nChanged ? ` (${nChanged})` : ""}</button>
                <div className="my-1 border-t border-line" />
                <button onClick={() => { exportGrid("csv"); setMenu(null); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2"><IDownload className="h-3.5 w-3.5 text-dim" /> Export CSV</button>
                <button onClick={() => { exportGrid("xlsx"); setMenu(null); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-fg hover:bg-panel-2"><IDownload className="h-3.5 w-3.5 text-dim" /> Export XLSX</button>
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
                <input type="checkbox" className="accent-green-500" checked={curTypes.length === allMarkets.length} onChange={() => setTypes(curTypes.length === allMarkets.length ? [allMarkets[0]?.key].filter(Boolean) as string[] : allMarkets.map((m) => m.key))} />
                All markets
              </label>
              {groups.map((g) => {
                const on = g.keys.filter((k) => curTypes.includes(k)).length;
                return (
                  <div key={g.label} className="py-0.5">
                    <label className="flex items-center gap-2 rounded px-2 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted hover:bg-panel-2">
                      <input type="checkbox" className="accent-green-500" checked={on === g.keys.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < g.keys.length; }}
                        onChange={() => { const next = on === g.keys.length ? curTypes.filter((k) => !g.keys.includes(k)) : [...new Set([...curTypes, ...g.keys])]; if (next.length) setTypes(next); }} />
                      {g.label}
                    </label>
                    {g.keys.map((k) => (
                      <label key={k} className="flex items-center gap-2 rounded py-1 pl-6 pr-2 text-xs hover:bg-panel-2">
                        <input type="checkbox" className="accent-green-500" checked={curTypes.includes(k)} onChange={() => { const next = curTypes.includes(k) ? curTypes.filter((x) => x !== k) : [...curTypes, k]; if (next.length) setTypes(next); }} />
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

  if (layout === "plays")
    return (
      <PlaysList evals={playerEvals} fmt={fmt} priced={priced} slate={slate} notice={notice} search={search}
        tools={<><ProjectionPicker toolbar />{pageMenu}</>}
        filterCount={(grid.phase !== "pregame" ? 1 : 0) + (curTypes.length !== allMarkets.length ? 1 : 0)}
        filters={<>
          <label className="flex min-h-9 items-center justify-between gap-4 text-[13.5px] text-muted">Market <span className="flex h-8 items-center rounded-lg border border-line bg-bg px-2">{marketSelect}</span></label>
          <details className="text-[13.5px] text-muted"><summary className="flex min-h-9 cursor-pointer items-center justify-between">Choose several markets <b className="font-semibold text-fg">{curTypes.length} of {allMarkets.length}</b></summary><div className="max-h-56 overflow-y-auto rounded-lg border border-line bg-bg p-1.5">{typeList}</div></details>
          <div className="flex min-h-9 items-center justify-between gap-4 text-[13.5px] text-muted">Games {phase}</div>
        </>} />
    );

  return (
    <div className="space-y-3">
      {/* toolbar: sport + games + prices in one card, then view / key filters / search */}
      <div className="flex items-center gap-4 rounded-xl border border-line bg-panel px-4 py-3">
        <div className="min-w-0 flex-1"><GameStrip slate={slate} bare /></div>
        <div className="shrink-0"><DataStatus sport={sport} /></div>
      </div>

      {/* one toolbar row: density (odds grid), the filters you use most, search, then projections / menu */}
      <div className="flex flex-wrap items-center gap-2 min-[1600px]:flex-nowrap">
        {!isPV && (
          <div className={seg} title="Grid density">
            {([["compact", "Compact"], ["full", "Full"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setGrid({ oddsFull: k === "full" })} className={segBtn(layout === k)}>{l}</button>
            ))}
          </div>
        )}
        {!atdMode && (
        <label className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px]">
          <span className="text-muted">Market</span>
          {marketSelect}
        </label>
        )}
        {layout === "player" && <span ref={setMainSlot} className="contents" />}
        {(layout === "compact" || layout === "full") && (
          <div className="relative">
            <button className={ctl} onClick={() => setMenu(menu === "books" ? null : "books")}>Books <b className="text-fg">{bookCols.length}</b> <IChevronDown className="h-3 w-3 text-dim" /></button>
          {menu === "books" && (
            <Menu onClose={() => setMenu(null)}>
              {(grid.bookOrder.length ? [...grid.bookOrder, ...BOOKS.map((b) => b.key).filter((k) => !grid.bookOrder.includes(k))] : BOOKS.map((b) => b.key)).map((k, i, arr) => (
                <div key={k} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-panel-2">
                  <input type="checkbox" className="accent-green-500" checked={!hiddenCols.includes(k)} onChange={() => setHiddenCols(hiddenCols.includes(k) ? hiddenCols.filter((x) => x !== k) : [...hiddenCols, k])} />
                  <BookBadge book={k} className="flex-1" />
                  <button disabled={i === 0} className="px-1 text-muted disabled:opacity-30" onClick={() => { const a = [...arr]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setGrid({ bookOrder: a }); }}>↑</button>
                  <button disabled={i === arr.length - 1} className="px-1 text-muted disabled:opacity-30" onClick={() => { const a = [...arr]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setGrid({ bookOrder: a }); }}>↓</button>
                </div>
              ))}
            </Menu>
          )}
          </div>
        )}
        {search}
        <button onClick={() => setMore(!more)} className={cx("flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors hover:bg-panel hover:text-fg", more ? "text-fg" : "text-muted")}>
          {more ? "− Fewer filters" : "+ More filters"}{!more && moreCount > 0 && <span className="rounded-full bg-strong px-1.5 text-[11px] text-bg">{moreCount}</span>}
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {layout === "player" && <AsideToggle />}
          <ProjectionPicker toolbar />
          {pageMenu}
        </div>
      </div>

      {notice}

      {more && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel/60 px-3 py-2.5">
          {!atdMode && <div className="relative">
            <button className={ctl} onClick={() => setMenu(menu === "bets" ? null : "bets")}>Bet types <b className="text-fg">{curTypes.length} of {allMarkets.length}</b> <IChevronDown className="h-3 w-3 text-dim" /></button>
          {menu === "bets" && (
            <Menu onClose={() => setMenu(null)}>
              {typeList}
            </Menu>
          )}
          </div>}
          <div className="relative">
            <button className={ctl} onClick={() => setMenu(menu === "events" ? null : "events")}>Games <b className="text-fg">{selectedGames.length || slate.games.length} of {slate.games.length}</b> <IChevronDown className="h-3 w-3 text-dim" /></button>
          {menu === "events" && (
            <Menu onClose={() => setMenu(null)}>
              <button className="mb-1 px-2 text-[11px] text-pos" onClick={() => app.set({ selectedGames: [] })}>All events</button>
              {slate.games.map((g) => (
                <label key={g.id} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-panel-2">
                  <input type="checkbox" className="accent-green-500" checked={selectedGames.includes(g.id)} onChange={() => app.toggleGame(g.id)} />
                  {slate.teams[g.awayId].abbr} @ {slate.teams[g.homeId].abbr} <span className="text-dim">{fmtDay(g.start)} {fmtTime(g.start)}</span>
                </label>
              ))}
            </Menu>
          )}
          </div>
          {phase}
          {layout === "player" && <span ref={setMoreSlot} className="contents" />}
        </div>
      )}

      {/* grid */}
      {isPV ? <PlayerView evals={playerEvals} fmt={fmt} mode={layout as "player" | "ladders" | "td" | "parlays"} slots={{ main: mainSlot, more: more ? moreSlot : null, showMore: more }} /> : (
      <div ref={parentRef} className="h-[calc(100vh-268px)] min-h-[400px] overflow-auto rounded-xl border border-line bg-panel">
        <table className={cx("w-max min-w-full border-separate border-spacing-0", layout === "full" ? "text-[13px]" : "text-xs")}>
          <thead className="sticky top-0 z-20">
            <tr className="bg-panel-2 text-left text-[11px] uppercase tracking-wide text-muted">
              <th className="sticky left-0 z-30 w-56 min-w-56 border-b border-r border-line bg-panel-2 px-3 py-2"><button onClick={() => toggleSort("player")} className="flex items-center gap-1">Player <SortIcon col="player" /></button></th>
              <th className="border-b border-line px-2 py-2"><button onClick={() => toggleSort("time")} className="flex items-center gap-1">Time <SortIcon col="time" /></button></th>
              {layout !== "full" ? (
                <>
                  <th className="border-b border-line px-2 py-2 text-right"><button onClick={() => toggleSort("proj")} className="ml-auto flex items-center gap-1">Proj <SortIcon col="proj" /></button></th>
                  <th className="border-b border-line px-2 py-2 text-left">Bet</th>
                  <th className="border-b border-line px-2 py-2 text-center"><button onClick={() => toggleSort("edge")} className="mx-auto flex items-center gap-1">Edge % <SortIcon col="edge" /></button></th>
                  <th className="border-b border-line px-2 py-2 text-right">Fair</th>
                  <th className={cx("border-b border-line px-2 py-2 text-left", layout === "compact" && "border-r")}>Best Price</th>
                  {layout === "best" && <th className="border-b border-line px-2 py-2 text-left">Other books (best → worst)</th>}
                </>
              ) : (
                <>
                  <th className="border-b border-line px-2 py-2 text-center"><button onClick={() => toggleSort("proj")} className="flex items-center gap-1">Proj <SortIcon col="proj" /></button></th>
                  <th className="border-b border-line px-2 py-2 text-center"><button onClick={() => toggleSort("edge")} className="flex items-center gap-1">Fair <SortIcon col="edge" /></button></th>
                  <th className="border-b border-r border-line px-2 py-2 text-center">Best</th>
                </>
              )}
              {layout !== "best" && bookCols.map((k) => (
                <th key={k} className={cx("border-b border-line px-2 py-2 text-center", layout === "compact" ? "min-w-[92px]" : "min-w-[196px] px-3")}>
                  <button onClick={() => toggleSort(k)} className="inline-flex items-center gap-1 normal-case tracking-normal"><BookBadge book={k} size="sm" className="font-semibold text-fg" /> <SortIcon col={k} /></button>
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
                <tr key={e.prop.id} data-index={it.index} ref={v.measureElement} className={cx("group", isAlt && "bg-bg/40")}>
                  <td className="sticky left-0 z-10 border-b border-r border-line bg-panel px-3 py-1.5 group-hover:bg-panel-2">
                    {isAlt ? (
                      <div className="pl-9 text-[11px] text-muted">Alt {fmtLine(e.line)}</div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Headshot name={e.player.name} color={e.team.color} size={26} src={e.player.headshot} />
                        <div className="min-w-0 flex-1">
                          <Link href={`/player/${e.player.id}?market=${e.market.key}&line=${e.line}`} className="block truncate font-semibold hover:text-pos">{e.player.name}</Link>
                          <div className="truncate text-[10px] text-dim">{e.player.pos} · {e.team.abbr} {e.game.homeId === e.team.id ? "vs" : "@"} {e.opp.abbr}</div>
                        </div>
                        {r.kind === "prop" && r.alts.length > 0 && (
                          <button onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(e.prop.id)) n.delete(e.prop.id); else n.add(e.prop.id); return n; })} className="rounded border border-line px-1 text-[10px] text-muted hover:text-fg">
                            Alts {expanded.has(e.prop.id) ? "−" : `+${r.alts.length}`}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap border-b border-line px-2 text-[11px] text-muted">{isAlt ? "" : <>{fmtDay(e.game.start)}<br />{fmtTime(e.game.start)}</>}</td>
                  {layout !== "full" && <LeanCells e={e} fmt={fmt} layout={layout} bookCols={bookCols} changed={changed} now={now} />}
                  {layout === "full" && <>
                  <td className="border-b border-line px-4 text-center font-semibold tabular-nums">
                    {e.projection != null ? (e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(1)) : <span className="text-dim">—</span>}
                  </td>
                  <td className="border-b border-line px-4 text-center tabular-nums">
                    {e.fair ? (
                      <div className="space-y-1 leading-tight">
                        <div>o {formatOdds(e.fair.over, fmt)}</div>
                        <div className="text-muted">u {formatOdds(e.fair.under, fmt)}</div>
                      </div>
                    ) : <span className="text-dim">—</span>}
                  </td>
                  <td className="whitespace-nowrap border-b border-r border-line px-4 text-center tabular-nums">
                    <div className="space-y-1 leading-tight">
                      <div>{e.best.over ? <>{formatOdds(e.best.over.odds, fmt)} <BookBadge book={e.best.over.book} size="xs" className="text-dim" /></> : "—"}</div>
                      <div className="text-muted">{e.best.under ? <>{formatOdds(e.best.under.odds, fmt)} <BookBadge book={e.best.under.book} size="xs" className="text-dim" /></> : "—"}</div>
                    </div>
                  </td>
                  {bookCols.map((k) => {
                    const b = e.books.find((x) => x.book === k);
                    const ch = changed[`${e.prop.id}|${k}`];
                    return (
                      <td key={k} className={cx("border-b border-l border-line/50 p-0", ch && "changed", ch && now - ch < 2500 && "flash")}>
                        {b ? <BookCell b={b} e={e} fmt={fmt} showEdge={grid.showEdge} /> : <span className="block text-center text-dim">—</span>}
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
      )}
    </div>
  );
}

function BookCell({ b, e, fmt, showEdge }: { b: EvalBook; e: EvalProp; fmt: OddsFormat; showEdge: boolean }) {
  const isBest = (side: "over" | "under") => (side === "over" ? e.best.over : e.best.under)?.odds === (side === "over" ? b.over : b.under) && b.line === e.line;
  const half = (side: "over" | "under") => {
    const odds = side === "over" ? b.over : b.under;
    const edge = side === "over" ? b.edgeOver : b.edgeUnder;
    if (odds == null) return <div className="px-2 py-0.5 text-dim">—</div>;
    const lbl = e.market.binary ? (side === "over" ? "Y" : "N") : `${side === "over" ? "o" : "u"}${fmtLine(b.line)}`;
    return (
      <div className="grid grid-cols-[48px_1fr_64px] items-center gap-2 px-3 py-1.5" style={{ background: edgeBg(edge) }}>
        <span className={cx("text-[11px]", b.line !== e.line ? "text-warn" : edge != null && edge > 0 ? "text-fg/70" : "text-dim")}>{lbl}</span>
        <span className={cx("text-right tabular-nums", isBest(side) ? "font-bold text-pos" : "font-medium")}>{showEdge ? (edge != null ? formatPct(edge) : "—") : formatOdds(odds, fmt)}</span>
        <span className={cx("text-right text-[11px] tabular-nums", edge != null && edge > 0 ? "text-up" : "text-dim")}>{!showEdge && edge != null ? formatPct(edge) : ""}</span>
      </div>
    );
  };
  return (
    <div className="leading-tight">
      {half("over")}
      <div className="border-t border-line/40">{half("under")}</div>
      {b.liquidity != null && <div className="px-3 pb-1 text-right text-[10px] text-dim">${b.liquidity >= 1000 ? (b.liquidity / 1000).toFixed(1) + "k" : b.liquidity}</div>}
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
function LeanCells({ e, fmt, layout, bookCols, changed, now }: { e: EvalProp; fmt: OddsFormat; layout: "compact" | "best"; bookCols: string[]; changed: Record<string, number>; now: number }) {
  const side = e.side;
  const isOver = side === "over";
  const fair = e.fair ? (isOver ? e.fair.over : e.fair.under) : null;
  const best = isOver ? e.best.over : e.best.under;
  const bestEdge = e.sideEdge?.edge ?? null;
  const priceOf = (b: EvalBook) => (isOver ? b.over : b.under);
  const edgeOf = (b: EvalBook) => (isOver ? b.edgeOver : b.edgeUnder);
  const leanLabel = e.market.binary ? (isOver ? "Yes" : "No") : `${isOver ? "o" : "u"}${fmtLine(e.line)}`;
  const tint = (x: number | null | undefined) => (x == null || x < 0.03 ? undefined : x >= 0.2 ? "rgba(34,197,94,0.35)" : x >= 0.1 ? "rgba(34,197,94,0.2)" : "rgba(34,197,94,0.09)");
  // column order: Proj, Bet, Edge %, Fair, Best price (then books)
  const cells = [
    <td key="proj" className="whitespace-nowrap border-b border-line px-2 text-right tabular-nums">
      {e.projection == null ? <span className="text-dim">—</span> : (
        <>
          <div className="text-[13px] font-semibold text-fg">{e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(1)}</div>
        </>
      )}
    </td>,
    <td key="bet" className="whitespace-nowrap border-b border-line px-2">
      <span className={cx("rounded px-1.5 py-0.5 text-[12px] font-semibold", isOver ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg")}>{leanLabel}</span>
    </td>,
    <td key="edge" className="whitespace-nowrap border-b border-line px-2 text-center">
      {bestEdge == null ? <span className="text-dim">—</span> : (
        <span className="inline-flex min-w-16 justify-center rounded-md px-1.5 py-0.5 text-[13px] font-bold tabular-nums" style={{ background: tint(bestEdge), color: bestEdge > 0 ? undefined : "var(--color-neg)" }}>{formatPct(bestEdge)}</span>
      )}
    </td>,
    <td key="fair" className="whitespace-nowrap border-b border-line px-2 text-right tabular-nums text-muted">{formatOdds(fair, fmt)}</td>,
    <td key="best" className={cx("whitespace-nowrap border-b border-line px-2", layout === "compact" && "border-r")}>
      {best ? <span className="flex items-center gap-1.5"><b className="tabular-nums">{formatOdds(best.odds, fmt)}</b><BookBadge book={best.book} size="xs" className="text-muted" /></span> : <span className="text-dim">—</span>}
    </td>,
  ];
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
    cells.push(
      <td key={k} className={cx("border-b border-line px-2 text-center tabular-nums", ch && "changed", ch && now - ch < 2500 && "flash")} style={{ background: tint(ed) }} title={ed != null ? `Edge ${formatPct(ed)}` : undefined}>
        {price == null ? <span className="text-dim">·</span> : (
          <div className="leading-tight">
            <span className={cx(best && b && best.book === b.book && b.line === e.line ? "font-bold text-pos" : "")}>{formatOdds(price, fmt)}</span>
            {b && b.line !== e.line && <div className="text-[9px] text-warn">{isOver ? "o" : "u"}{fmtLine(b.line)}</div>}
            {ed != null && ed >= 0.03 && <div className="text-[9px] text-pos">{formatPct(ed)}</div>}
          </div>
        )}
      </td>,
    );
  }
  return <>{cells}</>;
}

/** Show or hide the Player Cards side panel (Top Plays / Stars). */
function AsideToggle() {
  const off = useApp((s) => !!s.grid.pvAsideOff);
  const setGrid = useApp((s) => s.setGrid);
  return (
    <button onClick={() => setGrid({ pvAsideOff: !off })} className={cx("hidden h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold min-[1440px]:flex", off ? "border-line text-muted hover:text-fg" : "border-pos/40 bg-pos/10 text-pos")} title="Show or hide the Top plays / Stars panel">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M10 2.5v11" /></svg>
      Side Panel
    </button>
  );
}

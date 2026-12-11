"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { applyFilters } from "@/lib/filter";
import { marketsFor, MARKET_BY_KEY } from "@/lib/markets";
import { BOOKS, BOOK_BY_KEY, SPORTS, type Sport } from "@/lib/types";
import { formatOdds, formatPct, type OddsFormat } from "@/lib/odds";
import type { EvalBook, EvalProp } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import ProjectionPicker from "./ProjectionPicker";
import { BookBadge, Headshot, cx, edgeBg, fmtDay, fmtLine, fmtTime } from "./ui";
import { IChevron, IChevronDown, IDownload, ISearch, IArrowDown, IArrowUp } from "./icons";

type Row =
  | { kind: "group"; market: string; count: number }
  | { kind: "prop"; e: EvalProp; alts: EvalProp[] }
  | { kind: "alt"; e: EvalProp };

type SortCol = "player" | "time" | "proj" | "edge" | string;

export default function GridView({ slate, evals }: { slate: SlateBase; evals: EvalProp[] }) {
  const app = useApp();
  const { sport, setSport, grid, setGrid, filters, selectedGames, settings, setSettings, market } = app;
  const changed = useData((s) => s.changed);
  const clearUpdates = useData((s) => s.clearUpdates);
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ col: SortCol; dir: 1 | -1 }>({ col: "edge", dir: -1 });
  const [menu, setMenu] = useState<null | "bets" | "events" | "books">(null);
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
  const single = betTypes.length === 1 ? betTypes[0] : betTypes.length === allMarkets.length ? "all" : "custom";

  const bookCols = useMemo(() => {
    const order = grid.bookOrder.length ? [...grid.bookOrder, ...BOOKS.map((b) => b.key).filter((k) => !grid.bookOrder.includes(k))] : BOOKS.map((b) => b.key);
    const present = new Set(evals.flatMap((e) => e.books.map((b) => b.book)));
    return order.filter((k) => BOOK_BY_KEY[k] && !grid.hiddenBooks.includes(k) && (present.size === 0 || present.has(k)));
  }, [grid.bookOrder, grid.hiddenBooks, evals]);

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
  const layout = grid.layout ?? "compact";
  const colCount = layout === "tiles" ? 3 : layout === "best" ? 8 : layout === "compact" ? 7 + bookCols.length : 5 + bookCols.length;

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
    XLSX.writeFile(wb, `propsim-${sport.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.${type}`, { bookType: type });
  };

  const tb = "h-8 rounded-md border border-line bg-panel px-2.5 text-xs text-muted hover:text-fg";

  return (
    <div className="space-y-2">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <select value={sport} onChange={(e) => setSport(e.target.value as Sport)} className={cx(tb, "font-semibold text-fg")}>
          {SPORTS.map((s) => <option key={s}>{s}</option>)}
        </select>
        <div className="flex h-8 rounded-md border border-line bg-panel p-0.5 text-xs" title="Grid layout">
          {([["compact", "Compact"], ["tiles", "Tiles"], ["best", "Best Line"], ["full", "Full"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setGrid({ layout: k })} className={cx("rounded px-2.5", layout === k ? "bg-pos/15 font-semibold text-pos" : "text-muted hover:text-fg")}>{l}</button>
          ))}
        </div>
        <label className="flex h-8 items-center gap-2 rounded-md border border-pos/50 bg-pos/10 px-2.5 text-xs">
          <span className="font-semibold text-pos">Market</span>
          <select
            value={single}
            onChange={(e) => { const v = e.target.value; setGrid({ betTypes: v === "all" ? allMarkets.map((m) => m.key) : [v] }); app.set({ market: "all" }); }}
            className="bg-transparent font-semibold text-fg outline-none"
          >
            {allMarkets.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            <option value="all">All markets</option>
            {single === "custom" && <option value="custom">Custom ({betTypes.length})</option>}
          </select>
        </label>
        <div className="relative">
          <button className={tb} onClick={() => setMenu(menu === "bets" ? null : "bets")}>Bet Types <b className="text-fg">{betTypes.length} of {allMarkets.length}</b></button>
          {menu === "bets" && (
            <Menu onClose={() => setMenu(null)}>
              <div className="mb-1 flex gap-2 px-2 text-[11px]">
                <button className="text-pos" onClick={() => setGrid({ betTypes: allMarkets.map((m) => m.key) })}>All</button>
                <button className="text-muted" onClick={() => setGrid({ betTypes: [allMarkets[0]?.key].filter(Boolean) as string[] })}>None</button>
              </div>
              {allMarkets.map((m) => (
                <label key={m.key} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-panel-2">
                  <input type="checkbox" className="accent-green-500" checked={betTypes.includes(m.key)} onChange={() => { const next = betTypes.includes(m.key) ? betTypes.filter((x) => x !== m.key) : [...betTypes, m.key]; setGrid({ betTypes: next }); app.set({ market: "all" }); }} />
                  {m.label}
                </label>
              ))}
            </Menu>
          )}
        </div>
        <div className="flex h-8 rounded-md border border-line bg-panel p-0.5 text-xs">
          {(["pregame", "both", "live"] as const).map((p) => (
            <button key={p} onClick={() => setGrid({ phase: p })} className={cx("rounded px-2 capitalize", grid.phase === p ? "bg-panel-2 text-fg" : "text-muted")}>{p}</button>
          ))}
        </div>
        <div className="relative">
          <button className={tb} onClick={() => setMenu(menu === "events" ? null : "events")}>Events <b className="text-fg">{selectedGames.length || slate.games.length} of {slate.games.length}</b></button>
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
        <select className={tb} defaultValue="all" title="Event statuses">
          <option value="all">Statuses: All</option><option>Scheduled</option><option>In progress</option>
        </select>
        <ProjectionPicker compact />
        <div className="flex h-8 rounded-md border border-line bg-panel p-0.5 text-xs">
          {(["american", "decimal", "implied"] as OddsFormat[]).map((f) => (
            <button key={f} onClick={() => setSettings({ oddsFormat: f })} className={cx("rounded px-2", fmt === f ? "bg-panel-2 text-fg" : "text-muted")}>{f === "american" ? "US" : f === "decimal" ? "Dec" : "%"}</button>
          ))}
        </div>
        <button onClick={() => setGrid({ showEdge: !grid.showEdge })} className={cx(tb, grid.showEdge && "border-pos/50 text-pos")}>Edge %</button>
        <button onClick={clearUpdates} className={tb}>Clear Updates{Object.keys(changed).length ? ` (${Object.keys(changed).length})` : ""}</button>
        <div className="relative">
          <button className={tb} onClick={() => setMenu(menu === "books" ? null : "books")}>Columns</button>
          {menu === "books" && (
            <Menu onClose={() => setMenu(null)}>
              {(grid.bookOrder.length ? [...grid.bookOrder, ...BOOKS.map((b) => b.key).filter((k) => !grid.bookOrder.includes(k))] : BOOKS.map((b) => b.key)).map((k, i, arr) => (
                <div key={k} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-panel-2">
                  <input type="checkbox" className="accent-green-500" checked={!grid.hiddenBooks.includes(k)} onChange={() => setGrid({ hiddenBooks: grid.hiddenBooks.includes(k) ? grid.hiddenBooks.filter((x) => x !== k) : [...grid.hiddenBooks, k] })} />
                  <BookBadge book={k} className="flex-1" />
                  <button disabled={i === 0} className="px-1 text-muted disabled:opacity-30" onClick={() => { const a = [...arr]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setGrid({ bookOrder: a }); }}>↑</button>
                  <button disabled={i === arr.length - 1} className="px-1 text-muted disabled:opacity-30" onClick={() => { const a = [...arr]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setGrid({ bookOrder: a }); }}>↓</button>
                </div>
              ))}
            </Menu>
          )}
        </div>
        <button onClick={() => exportGrid("csv")} className={tb}><IDownload className="inline h-3.5 w-3.5" /> CSV</button>
        <button onClick={() => exportGrid("xlsx")} className={tb}><IDownload className="inline h-3.5 w-3.5" /> XLSX</button>
        <div className="relative ml-auto">
          <ISearch className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dim" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="h-8 w-40 rounded-md border border-line bg-panel pl-7 pr-2 text-xs outline-none" />
        </div>
      </div>

      {/* grid */}
      <div ref={parentRef} className="h-[calc(100vh-190px)] min-h-[400px] overflow-auto rounded-xl border border-line bg-panel">
        <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-20">
            <tr className="bg-panel-2 text-left text-[11px] uppercase tracking-wide text-muted">
              {layout === "tiles" ? (
                <>
                  <th className="sticky left-0 z-30 w-80 min-w-80 border-b border-r border-line bg-panel-2 px-4 py-3 text-[12px] font-semibold tracking-wider text-[#a3acbb]"><button onClick={() => toggleSort("player")} className="flex items-center gap-1">Player · Projection <SortIcon col="player" /></button></th>
                  <th className="w-44 min-w-44 border-b border-line px-3 py-3 text-[12px] font-semibold tracking-wider text-[#a3acbb]"><button onClick={() => toggleSort("edge")} className="flex items-center gap-1">Play · Edge <SortIcon col="edge" /></button></th>
                  <th className="w-full border-b border-line px-3 py-3 text-[12px] font-semibold tracking-wider text-[#a3acbb]">Every Book · Best → Worst</th>
                </>
              ) : (<>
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
                <th key={k} className={cx("border-b border-line px-2 py-2 text-center", layout === "compact" ? "min-w-[92px]" : "min-w-[150px]")}>
                  <button onClick={() => toggleSort(k)} className="inline-flex items-center gap-1 normal-case tracking-normal"><BookBadge book={k} size="sm" className="font-semibold text-fg" /> <SortIcon col={k} /></button>
                </th>
              ))}
              </>)}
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
              if (layout === "tiles") {
                return (
                  <tr key={e.prop.id} data-index={it.index} ref={v.measureElement} className={cx("group", isAlt && "bg-bg/40")}>
                    <td className="sticky left-0 z-10 border-b border-r border-line bg-panel px-4 py-3 group-hover:bg-panel-2">
                      {isAlt ? (
                        <div className="pl-12 text-[13px] text-muted">Alt Line {fmtLine(e.line)}</div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <Headshot name={e.player.name} color={e.team.color} size={36} src={e.player.headshot} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <Link href={`/player/${e.player.id}?market=${e.market.key}&line=${e.line}`} className="truncate text-[15px] font-semibold text-white hover:text-pos">{e.player.name}</Link>
                              <span className="shrink-0 rounded-md bg-[#1f2430] px-1.5 py-0.5 text-[12px] font-semibold tabular-nums text-white" title="Your projection">
                                Proj {e.projection != null ? (e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(1)) : "—"}
                              </span>
                            </div>
                            <div className="truncate text-[12px] text-[#a3acbb]">{e.player.pos} · {e.team.abbr} {e.game.homeId === e.team.id ? "vs" : "@"} {e.opp.abbr} · {fmtDay(e.game.start)} {fmtTime(e.game.start)}</div>
                          </div>
                          {r.kind === "prop" && r.alts.length > 0 && (
                            <button onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(e.prop.id)) n.delete(e.prop.id); else n.add(e.prop.id); return n; })} className="shrink-0 rounded-md border border-line px-1.5 py-0.5 text-[11px] text-[#a3acbb] hover:text-fg">
                              Alts {expanded.has(e.prop.id) ? "−" : `+${r.alts.length}`}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <TileCells e={e} fmt={fmt} changed={changed} now={now} />
                  </tr>
                );
              }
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
                  <td className="border-b border-line px-2 text-center font-semibold tabular-nums">
                    {e.projection != null ? (e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(1)) : <span className="text-dim">—</span>}
                  </td>
                  <td className="border-b border-line px-2 text-center tabular-nums">
                    {e.fair ? (
                      <div className="leading-tight">
                        <div>o {formatOdds(e.fair.over, fmt)}</div>
                        <div className="text-muted">u {formatOdds(e.fair.under, fmt)}</div>
                      </div>
                    ) : <span className="text-dim">—</span>}
                  </td>
                  <td className="border-b border-r border-line px-2 text-center tabular-nums">
                    <div className="leading-tight">
                      <div>{e.best.over ? <>{formatOdds(e.best.over.odds, fmt)} <BookBadge book={e.best.over.book} size="xs" className="text-dim" /></> : "—"}</div>
                      <div className="text-muted">{e.best.under ? <>{formatOdds(e.best.under.odds, fmt)} <BookBadge book={e.best.under.book} size="xs" className="text-dim" /></> : "—"}</div>
                    </div>
                  </td>
                  {bookCols.map((k) => {
                    const b = e.books.find((x) => x.book === k);
                    const ch = changed[`${e.prop.id}|${k}`];
                    return (
                      <td key={k} className={cx("border-b border-line p-0", ch && "changed", ch && now - ch < 2500 && "flash")}>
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
      <div className="flex items-center justify-between gap-1.5 px-2 py-0.5" style={{ background: edgeBg(edge) }}>
        {!showEdge && edge != null && (
          <span className={cx("w-[52px] shrink-0 text-[10px] tabular-nums", edge > 0 ? "text-pos" : "text-neg/70")}>{formatPct(edge)}</span>
        )}
        <span className={cx("text-[10px]", b.line !== e.line ? "text-warn" : edge != null && edge > 0 ? "text-fg/70" : "text-dim")}>{lbl}</span>
        <span className={cx("tabular-nums", isBest(side) && "font-bold text-pos")}>{showEdge ? (edge != null ? formatPct(edge) : "—") : formatOdds(odds, fmt)}</span>
      </div>
    );
  };
  return (
    <div className="leading-tight">
      {half("over")}
      {half("under")}
      {b.liquidity != null && <div className="px-2 pb-0.5 text-right text-[9px] text-dim">${b.liquidity >= 1000 ? (b.liquidity / 1000).toFixed(1) + "k" : b.liquidity}</div>}
    </div>
  );
}

function Menu({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute left-0 top-9 z-50 max-h-80 w-64 overflow-y-auto rounded-lg border border-line bg-panel p-1.5 shadow-2xl">{children}</div>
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
  const gap = e.projection != null && !e.market.binary ? e.projection - e.line : null;
  const agrees = gap == null || (isOver ? gap > 0 : gap < 0);
  const priceOf = (b: EvalBook) => (isOver ? b.over : b.under);
  const edgeOf = (b: EvalBook) => (isOver ? b.edgeOver : b.edgeUnder);
  const leanLabel = e.market.binary ? (isOver ? "Yes" : "No") : `${isOver ? "Over" : "Under"} ${fmtLine(e.line)}`;
  const tint = (x: number | null | undefined) => (x == null || x < 0.03 ? undefined : x >= 0.2 ? "rgba(34,197,94,0.35)" : x >= 0.1 ? "rgba(34,197,94,0.2)" : "rgba(34,197,94,0.09)");
  // column order: Proj, Bet, Edge %, Fair, Best price (then books)
  const cells = [
    <td key="proj" className="whitespace-nowrap border-b border-line px-2 text-right tabular-nums">
      {e.projection == null ? <span className="text-dim">—</span> : (
        <>
          <div className="text-[13px] font-semibold text-fg">{e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(1)}</div>
          {gap != null && <div className={cx("text-[10px]", agrees ? "text-pos/80" : "text-neg/80")}>{gap > 0 ? "+" : ""}{gap.toFixed(1)}</div>}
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

/** Tiles layout: the play with its edge stacked underneath, then every book best → worst as tiles. */
function TileCells({ e, fmt, changed, now }: { e: EvalProp; fmt: OddsFormat; changed: Record<string, number>; now: number }) {
  const over = e.side === "over";
  const books = e.books
    .filter((b) => b.line === e.line && (over ? b.over : b.under) != null)
    .map((b) => ({ book: b.book, odds: (over ? b.over : b.under)!, edge: (over ? b.edgeOver : b.edgeUnder) ?? null }))
    .sort((a, b) => b.odds - a.odds);
  const edge = books[0]?.edge ?? null;
  const fair = e.fair ? (over ? e.fair.over : e.fair.under) : null;
  const tint = (x: number | null) => (x == null || x < 0.03 ? undefined : x >= 0.2 ? "rgba(34,197,94,0.32)" : x >= 0.1 ? "rgba(34,197,94,0.18)" : "rgba(34,197,94,0.08)");
  const edgeCls = (x: number | null) => (x == null ? "text-[#7b8494]" : x >= 0.2 ? "text-[#4ade80]" : x > 0 ? "text-[#e8eaee]" : "text-[#f87171]");
  const lean = e.market.binary ? (over ? "Yes" : "No") : `${over ? "Over" : "Under"} ${fmtLine(e.line)}`;
  return (
    <>
      <td className="border-b border-line px-3 py-2">
        <div className={cx("inline-flex min-w-36 flex-col overflow-hidden rounded-lg border", over ? "border-[#22c55e55]" : "border-[#ef444455]")}>
          <div className={cx("px-3 py-1.5", over ? "bg-[#22c55e26]" : "bg-[#ef444426]")}>
            <div className={cx("whitespace-nowrap text-[15px] font-bold", over ? "text-[#4ade80]" : "text-[#f87171]")}>{lean}</div>
            <div className="text-[11px] font-medium text-[#c7cdd8]">{e.market.label}</div>
          </div>
          <div className="flex items-center justify-between gap-2 px-3 py-1" style={{ background: tint(edge) ?? "#161920" }}>
            <span className={cx("text-[15px] font-bold tabular-nums", edgeCls(edge))}>{formatPct(edge)}</span>
            <span className="whitespace-nowrap text-[11px] text-[#a3acbb]">Fair {formatOdds(fair, fmt)}</span>
          </div>
        </div>
      </td>
      <td className="border-b border-line px-3 py-2">
        <div className="flex flex-wrap gap-1.5">
          {books.map((b, i) => {
            const ch = changed[`${e.prop.id}|${b.book}`];
            return (
              <div key={b.book} className={cx("flex w-[84px] flex-col items-center rounded-lg border py-1", i === 0 ? "border-[#22c55e88]" : "border-[#2c313d]", ch && "changed", ch && now - ch < 2500 && "flash")} style={{ background: tint(b.edge) ?? "#161920" }}>
                <BookBadge book={b.book} size="xs" className="text-[11px] text-[#c7cdd8] [&>span:last-child]:max-w-[52px]" />
                <span className="text-[15px] font-semibold tabular-nums text-white">{formatOdds(b.odds, fmt)}</span>
                <span className={cx("text-[11px] font-medium tabular-nums", edgeCls(b.edge))}>{formatPct(b.edge)}</span>
              </div>
            );
          })}
          {!books.length && <span className="text-[13px] text-[#7b8494]">No Prices</span>}
        </div>
      </td>
    </>
  );
}

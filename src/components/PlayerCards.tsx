"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import type { EdgeOpp } from "@/lib/edges";
import type { Side } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import { PickButton, PlacedToggle, Slip, placedKey, usePlaced } from "./edges/common";
import DataStatus from "./DataStatus";
import GameStrip from "./GameStrip";
import LoadProjections from "./LoadProjections";
import ModelChips from "./model/ModelChips";
import PlayDetails, { betText } from "./plays/PlayDetails";
import { CheckRow, Drawer, FiltersButton, NumberRow, OptRow, PlayerPhoto, money, useWide, when } from "./plays/common";
import type { AltStep, LadderRow, MarketRow } from "./PlayerView";
import { BookBadge, cx, fmtLine } from "./ui";

/** The parts of the page GridView owns: search, projections, menu and the shared filters. */
export interface CardsChrome { priced: boolean; slate: SlateBase; notice?: React.ReactNode; search: React.ReactNode; tools: React.ReactNode; filters: React.ReactNode; filterCount: number }

interface Props extends CardsChrome {
  players: MarketRow[][]; // one list per player, best edge first
  fmt: OddsFormat;
  inEdge: (r: MarketRow) => boolean;
  stakeOf: (r: MarketRow) => { amt: number; atd: boolean } | null;
  toOpp: (r: MarketRow) => EdgeOpp | null;
  altOpp: (a: AltStep) => EdgeOpp;
  ladderFor: (playerId: string, marketKey: string) => LadderRow[];
  starIds: Set<string>;
  simulate: (r: MarketRow) => string | null | undefined;
}

type Tab = "plays" | "stars" | "all";
const SORTS = [["edge", "Best edge"], ["count", "Most plays"], ["time", "Game time"], ["player", "Player"], ["team", "Team"]] as const;
type SortKey = (typeof SORTS)[number][0];
const NONE: string[] = [];
const rowKey = (r: MarketRow) => `${r.e.player.id}|${r.e.market.key}`;

/** Player Cards: each player's plays together, with every other market one click away. */
export default function PlayerCards({ players, fmt, inEdge, stakeOf, toOpp, altOpp, ladderFor, starIds, simulate, priced, slate, notice, search, tools, filters, filterCount }: Props) {
  const sport = useApp((s) => s.sport);
  const football = sport !== "NBA";
  const setGrid = useApp((s) => s.setGrid);
  const { threshold: floorPct, atdThreshold } = useApp((s) => s.edgePrefs);
  const atdPct = atdThreshold ?? 1;
  const setEdgePrefs = useApp((s) => s.setEdgePrefs);
  const ap = useApp((s) => s.altPrefs);
  const setAltPrefs = useApp((s) => s.setAltPrefs);
  const maxEdge = useApp((s) => s.grid.pvMaxEdge ?? null);
  const minOdds = useApp((s) => s.grid.pvMinOdds ?? null);
  const maxOdds = useApp((s) => s.grid.pvMaxOdds ?? null);
  const showFair = useApp((s) => !!s.grid.pvShowFair);
  const starMin = useApp((s) => s.grid.pvStarMin ?? 2);
  const myStars = useApp((s) => s.grid.pvStars) ?? NONE;
  const allMyBooks = useApp((s) => s.settings.myBooks);
  const hiddenBy = useApp((s) => s.grid.pvHiddenBooksBy);
  const hidden = useApp((s) => s.grid.pvHiddenBooksBy?.[s.sport] ?? s.grid.pvHiddenBooks) ?? NONE; // per sport, shared with Plays
  const setHidden = (list: string[]) => setGrid({ pvHiddenBooksBy: { ...hiddenBy, [sport]: list } });

  const hot = (r: MarketRow) => inEdge(r) || r.alts.length > 0;
  const withPlays = players.filter((rows) => rows.some(hot));
  const stars = players.filter((rows) => starIds.has(rows[0].e.player.id));
  const tabPref = useApp((s) => (s.grid.pvCardTab ?? "plays") as Tab);
  const tab: Tab = priced ? tabPref : "all";
  const inTab = tab === "plays" ? withPlays : tab === "stars" ? stars : players;

  const [sortBy, setSortBy] = useState<SortKey>("edge");
  const list = useMemo(() => {
    if (sortBy === "edge") return inTab; // already best edge first
    const val = (rows: MarketRow[]) => (sortBy === "count" ? -rows.filter(inEdge).length : sortBy === "time" ? rows[0].e.game.start : sortBy === "player" ? rows[0].e.player.name : rows[0].e.team.abbr);
    return [...inTab].sort((a, b) => { const x = val(a), y = val(b); return x < y ? -1 : x > y ? 1 : 0; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inTab, sortBy]);

  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  /** What a closed card lists: its plays, plus smaller star edges on the Stars tab. */
  const top = (rows: MarketRow[]) => rows.filter((r) => hot(r) || (tab === "stars" && !r.e.market.binary && r.edge != null && r.edge * 100 >= starMin && (maxEdge == null || r.edge * 100 <= maxEdge)));
  const shownOf = (rows: MarketRow[]) => (open.has(rows[0].e.player.id) ? rows : top(rows));

  const wide = useWide();
  const [selKey, setSelKey] = useState<string | null>(null);
  const visible = list.flatMap(shownOf);
  const sel = visible.find((r) => rowKey(r) === selKey && toOpp(r)) ?? (wide ? visible.find((r) => toOpp(r)) : undefined);
  const selOpp = sel && toOpp(sel);
  const sim = sel && simulate(sel);
  const details = sel && selOpp && (
    <PlayDetails key={rowKey(sel)} fmt={fmt} action={<PickButton o={selOpp} />}
      pl={{ e: sel.e, side: selOpp.side, line: selOpp.line, edge: selOpp.edge, p: selOpp.p, books: [{ book: selOpp.book, odds: selOpp.odds, edge: selOpp.edge }] }}
      lines={sel.e.market.binary ? undefined : <AllLines rows={ladderFor(sel.e.player.id, sel.e.market.key).filter((l) => l.line >= sel.e.line)} main={sel.e.line} side0={selOpp.side} fmt={fmt} showFair={showFair} altOpp={altOpp} />}
      link={sim ? <Link href={sim} className="hover:text-fg hover:underline">Simulate</Link> : undefined} />
  );

  const nFilters = filterCount + (maxEdge != null ? 1 : 0) + (minOdds != null || maxOdds != null ? 1 : 0) + (hidden.length ? 1 : 0) + (ap.requireAgree ? 1 : 0);
  const nPlays = withPlays.reduce((n, rows) => n + rows.filter(inEdge).length, 0);
  const allOpen = list.length > 0 && list.every((rows) => open.has(rows[0].e.player.id));
  const TABS: [Tab, string, number, string][] = [
    ["plays", "With plays", withPlays.length, "Players with a main or alt line at your minimum edge"],
    ["stars", "Stars", stars.length, `${sport === "NFL" ? "Your NFL star list" : "Top 20% at each position by projection"}, plus players you star. Also lists edges from ${starMin}%.`],
    ["all", "All players", players.length, "Everyone with a posted line"],
  ];

  return (
    <div className="flex items-start gap-8">
      <div className="@container mx-auto min-w-0 max-w-[1180px] flex-1 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">{withPlays.length} {sport} {withPlays.length === 1 ? "player" : "players"} with plays</h1>
            <p className="mt-1 text-[14px] text-muted">{nPlays} main-line {nPlays === 1 ? "edge" : "edges"} · {floorPct}%+ edge{football ? `, ${atdPct}%+ on Anytime TD` : ""}, {ap.threshold}%+ on alt lines</p>
          </div>
          <DataStatus sport={sport} />
        </div>

        <div className="mt-5"><GameStrip slate={slate} bare /></div>
        {notice && <div className="mt-4">{notice}</div>}

        <div className="mt-5 flex flex-wrap items-center gap-2 @[680px]:flex-nowrap">
          {search}
          <label className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted">
            Sort
            <select value={sortBy} onChange={(ev) => setSortBy(ev.target.value as SortKey)} className="bg-transparent font-semibold text-fg outline-none">
              {SORTS.map(([k, l]) => <option key={k} value={k} className="bg-panel">{l}</option>)}
            </select>
          </label>
          <FiltersButton count={nFilters}>
            {filters}
            <NumberRow label="Minimum edge" unit="%" step={0.5} value={floorPct} onChange={(v) => setEdgePrefs({ threshold: Math.max(0, v) })} />
            <OptRow label="Maximum edge" unit="%" step={5} value={maxEdge} onChange={(v) => setGrid({ pvMaxEdge: v == null ? null : Math.max(0, v) })} />
            {football && <NumberRow label="Minimum Anytime TD edge" unit="%" step={0.5} value={atdPct} onChange={(v) => setEdgePrefs({ atdThreshold: Math.max(0, v) })} />}
            <OptRow label="Shortest odds" step={25} value={minOdds} title="Leave out prices below this" onChange={(v) => setGrid({ pvMinOdds: v })} />
            <OptRow label="Longest odds" step={25} value={maxOdds} title="Leave out prices above this" onChange={(v) => setGrid({ pvMaxOdds: v })} />
            <NumberRow label="Minimum alt line edge" unit="%" step={2.5} value={ap.threshold} onChange={(v) => setAltPrefs({ threshold: v })} />
            <NumberRow label="Minimum alt line hit chance" unit="%" step={5} value={ap.minProb} onChange={(v) => setAltPrefs({ minProb: v })} />
            <CheckRow label="Projection agrees with alt line" on={ap.requireAgree} onChange={(v) => setAltPrefs({ requireAgree: v })} />
            <NumberRow label="Minimum edge for stars" unit="%" step={1} value={starMin} title="On the Stars tab, also list main lines from this edge up" onChange={(v) => setGrid({ pvStarMin: Math.max(0, v) })} />
            <CheckRow label="Show fair odds instead of edge" on={showFair} onChange={(v) => setGrid({ pvShowFair: v })} />
            <details className="text-[13.5px] text-muted">
              <summary className="flex min-h-9 cursor-pointer items-center justify-between">Books <b className="font-semibold text-fg">{allMyBooks.filter((b) => !hidden.includes(b)).length} of {allMyBooks.length}</b></summary>
              <div className="rounded-lg border border-line bg-bg p-1.5">
                {allMyBooks.map((k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-panel-2">
                    <input type="checkbox" checked={!hidden.includes(k)} onChange={(ev) => setHidden(ev.target.checked ? hidden.filter((x) => x !== k) : [...hidden, k])} className="accent-[var(--color-fg)]" />
                    <BookBadge book={k} size="sm" className="text-fg" />
                  </label>
                ))}
                {hidden.length > 0 && <button onClick={() => setHidden([])} className="px-1.5 py-1 text-[12px] font-semibold text-fg hover:underline">Show all books</button>}
              </div>
            </details>
          </FiltersButton>
          <div className="ml-auto flex items-center gap-2">{tools}</div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div role="tablist" aria-label="Players shown" className="no-scrollbar flex gap-1 overflow-x-auto">
            {TABS.map(([k, l, n, t]) => (
              <button key={k} role="tab" aria-selected={tab === k} title={t} onClick={() => setGrid({ pvCardTab: k })}
                className={cx("h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-[14px] font-semibold", tab === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>
                {l} <span className={cx("ml-0.5 font-normal tabular-nums", tab === k ? "text-muted" : "text-dim")}>{n}</span>
              </button>
            ))}
          </div>
          {list.length > 0 && <button onClick={() => setOpen(allOpen ? new Set() : new Set(list.map((rows) => rows[0].e.player.id)))} className="hidden shrink-0 text-[13px] font-medium text-muted hover:text-fg @[520px]:block">{allOpen ? "Collapse all" : "Expand all"}</button>}
        </div>

        <div className="mt-4 space-y-3">
          {!priced && <LoadProjections />}
          {list.map((rows) => {
            const id = rows[0].e.player.id;
            return <Card key={id} rows={rows} shown={shownOf(rows)} closedCount={top(rows).length} open={open.has(id)} onToggle={() => toggle(id)} star={starIds.has(id)} pinned={myStars.includes(id)}
              onStar={() => setGrid({ pvStars: myStars.includes(id) ? myStars.filter((x) => x !== id) : [...myStars, id] })}
              fmt={fmt} showFair={showFair} inEdge={inEdge} stakeOf={stakeOf} toOpp={toOpp} selected={sel ? rowKey(sel) : null} onSelect={(r) => setSelKey(rowKey(r))} />;
          })}
          {!list.length && (
            <div className="rounded-xl bg-panel px-6 py-10 text-center text-sm text-muted">
              {players.length ? <>No {tab === "stars" ? "stars" : "players with plays"} match right now. <button onClick={() => setGrid({ pvCardTab: "all" })} className="font-semibold text-fg underline">Show all {players.length}</button></> : "No players match your search and filters."}
            </div>
          )}
        </div>
      </div>

      {wide && (
        <aside aria-label="Player details and bet slip" className="sticky top-14 -my-6 -mr-5 h-[calc(100vh-56px)] w-[372px] shrink-0 overflow-y-auto border-l border-line px-5 py-6">
          {details && <div className="mb-6">{details}</div>}
          <Slip />
        </aside>
      )}
      {!wide && details && <Drawer onClose={() => setSelKey(null)}>{details}</Drawer>}
    </div>
  );
}

interface CardProps extends Pick<Props, "fmt" | "inEdge" | "stakeOf" | "toOpp"> {
  rows: MarketRow[]; shown: MarketRow[]; closedCount: number; open: boolean; onToggle: () => void; star: boolean; pinned: boolean; onStar: () => void;
  showFair: boolean; selected: string | null; onSelect: (r: MarketRow) => void;
}

function Card({ rows, shown, closedCount, open, onToggle, star, pinned, onStar, selected, onSelect, ...row }: CardProps) {
  const { e } = rows[0];
  const isPlaced = usePlaced();
  const placed = rows.some((r) => { const o = row.toOpp(r); return o && isPlaced(placedKey(r.e.prop.id, o.side, o.line)); });
  const more = rows.length - closedCount;
  return (
    <section aria-label={e.player.name} className="rounded-xl bg-panel px-4 pb-1 pt-3.5">
      <header className="flex items-center gap-3 pb-3">
        <PlayerPhoto e={e} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-bold leading-snug tracking-[-0.015em] text-strong"><Link href={`/player/${e.player.id}`} className="hover:underline">{e.player.name}</Link></h2>
          <div className="text-[13px] leading-snug text-muted">{e.player.pos ? `${e.player.pos} ` : ""}{e.team.abbr} {e.game.homeId === e.team.id ? "vs" : "at"} {e.opp.abbr} · <span className="whitespace-nowrap text-dim">{when(e.game.start)}</span></div>
          {e.game.sport === "NFL" && <ModelChips name={e.player.name} team={e.team.abbr} pos={e.player.pos} opp={e.opp.abbr} className="mt-0.5" />}
        </div>
        {placed && <span className="shrink-0 text-[12px] font-semibold text-up">✓ Bet placed</span>}
        <button onClick={onStar} aria-pressed={pinned} aria-label={pinned ? `Remove ${e.player.name} from your stars` : `Star ${e.player.name}`} title={pinned ? "Remove from your stars" : star ? "Already a star. Click to keep it on your list" : "Mark as a star"}
          className={cx("shrink-0 rounded-lg px-2 py-1 text-[17px] leading-none", pinned ? "text-warn" : star ? "text-warn/50" : "text-dim hover:text-warn")}>{star ? "★" : "☆"}</button>
      </header>
      <ul>{shown.map((r) => <MarketLine key={r.e.prop.id} r={r} {...row} selected={selected === rowKey(r)} onSelect={() => onSelect(r)} />)}</ul>
      {more > 0 && <button onClick={onToggle} aria-expanded={open} className="w-full border-t border-line py-2.5 text-left text-[13px] font-medium text-muted hover:text-fg">{open ? "Show fewer" : closedCount ? `${more} more ${more === 1 ? "market" : "markets"}` : `No plays. Show ${more} ${more === 1 ? "market" : "markets"}`}</button>}
    </section>
  );
}

/** One market on a card, laid out like a row on Plays. */
function MarketLine({ r, fmt, showFair, inEdge, stakeOf, toOpp, selected, onSelect }: { r: MarketRow; selected: boolean; onSelect: () => void } & Pick<CardProps, "fmt" | "showFair" | "inEdge" | "stakeOf" | "toOpp">) {
  const o = toOpp(r), st = stakeOf(r), good = inEdge(r);
  const isPlaced = usePlaced();
  const key = o && placedKey(r.e.prop.id, o.side, o.line);
  const side: Side = r.over ? "over" : "under";
  const fair = r.fair != null ? formatOdds(r.fair, fmt) : "—";
  const bet = betText({ e: r.e, side, line: r.best?.line ?? r.e.line, edge: 0, p: 0, books: [] });
  return (
    <li onClick={o ? onSelect : undefined}
      className={cx("-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t border-line px-2 py-2.5 @[640px]:grid-cols-[minmax(0,1fr)_84px_160px_44px_96px] @[900px]:grid-cols-[minmax(0,1fr)_92px_170px_52px_98px]",
        o && "cursor-pointer", selected ? "rounded-lg bg-panel-2" : o && "hover:bg-panel-2/50")}>
      <div className="min-w-0">
        {o ? <button className={cx("text-left text-[15px] font-semibold leading-snug", good ? "text-strong" : "text-fg")}>{bet}</button> : <span className="text-[15px] font-semibold text-fg">{bet}</span>}
        <div className="text-[12.5px] leading-snug text-dim">
          {r.e.projection != null && <>Proj {r.e.market.binary ? `${(r.e.projection * 100).toFixed(0)}%` : r.e.projection.toFixed(1)}</>}
          {r.alts.length > 0 && <span className="whitespace-nowrap font-medium text-warn">{r.e.projection != null && " · "}{r.alts.length} alt {r.alts.length === 1 ? "line" : "lines"}, best {formatPct(Math.max(...r.alts.map((a) => a.edge)), 1)}</span>}
        </div>
      </div>
      <div className={cx("text-right text-[18px] font-bold tabular-nums tracking-[-0.02em]", showFair ? "text-strong" : good ? "text-pos" : "text-muted")} title={showFair ? `${formatPct(r.edge)} edge` : `Fair ${fair}`}>
        {showFair ? fair : r.edge != null ? formatPct(r.edge, 1) : "—"}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {r.best ? <><b className="text-[16px] font-bold tabular-nums text-strong">{formatOdds(r.best.odds, fmt)}</b><BookBadge book={r.best.book} size="sm" className="text-[13px]! text-fg" /></> : <span className="text-dim">No price</span>}
      </div>
      <div className="hidden text-right text-[14px] font-semibold tabular-nums text-muted @[640px]:block" title={st ? (st.atd ? "From your Anytime TD stake table" : "1 unit") : "Below your minimum edge, so no stake is suggested"}>{st ? money(st.amt) : ""}</div>
      <div className="flex items-center justify-end gap-1.5" onClick={(ev) => ev.stopPropagation()}>
        {o && key && <>{((r.edge ?? 0) > 0 || isPlaced(key)) && <PickButton o={o} compact />}<PlacedToggle k={key} /></>}
      </div>
    </li>
  );
}

/** Every posted line for one market, from the main line up. Click a line for each book's price. */
function AllLines({ rows, main, side0, fmt, showFair, altOpp }: { rows: LadderRow[]; main: number; side0: Side; fmt: OddsFormat; showFair: boolean; altOpp: (a: AltStep) => EdgeOpp }) {
  const [side, setSide] = useState<Side>(side0);
  const [openLine, setOpenLine] = useState<number | null>(null);
  const ap = useApp((s) => s.altPrefs);
  const list = rows.filter((l) => l[side]);
  const value = (s: AltStep) => (showFair ? formatOdds(probToAmerican(s.p), fmt) : formatPct(s.edge, 1));
  const cls = (s: AltStep) => (showFair ? "text-strong" : s.edge * 100 >= ap.threshold ? "text-pos" : "text-muted");
  return (
    <div>
      <div className="flex items-center justify-between text-[12px] text-dim">
        <div role="tablist" aria-label="Side" className="flex gap-1">
          {(["over", "under"] as Side[]).map((s) => <button key={s} role="tab" aria-selected={side === s} onClick={() => setSide(s)} className={cx("h-7 rounded-md px-2.5 text-[13px] font-semibold capitalize", side === s ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>{s}</button>)}
        </div>
        Chance · Price · {showFair ? "Fair" : "Edge"}
      </div>
      <ul className="mt-2 text-[13.5px] tabular-nums">
        {list.map((l) => {
          const s = l[side]!, books = l.all.filter((b) => b[side]), on = openLine === l.line;
          return (
            <li key={l.line} className="border-t border-line">
              <div className="grid grid-cols-[52px_34px_minmax(0,1fr)_54px_62px] items-center gap-x-2 py-1.5">
                <button onClick={() => setOpenLine(on ? null : l.line)} aria-expanded={on} title={l.line === main ? "Main line. Click for every book" : "Click for every book"} className={cx("text-left font-semibold hover:underline", l.line === main ? "text-strong" : "text-fg")}>{fmtLine(l.line)}{l.line === main && <span className="block text-[10.5px] font-medium leading-none text-dim">main</span>}</button>
                <span className="text-right text-muted">{(s.p * 100).toFixed(0)}%</span>
                <span className="flex min-w-0 items-center justify-end gap-1.5 font-bold text-strong">{formatOdds(s.odds, fmt)}<BookBadge book={s.book} size="sm" iconOnly /></span>
                <span className={cx("text-right font-semibold", cls(s))}>{value(s)}</span>
                {s.edge > 0 ? <PickButton o={altOpp(s)} compact /> : <span />}
              </div>
              {on && (
                <ul className="mb-2 space-y-1 rounded-lg bg-panel-2 px-3 py-2 text-[13px]">
                  {books.map((b) => { const x = b[side]!; return <li key={b.book} className="flex items-center gap-3"><BookBadge book={b.book} size="sm" className="flex-1 text-muted" /><b className="text-strong">{formatOdds(x.odds, fmt)}</b><span className={cx("w-14 text-right", cls(x))}>{value(x)}</span></li>; })}
                </ul>
              )}
            </li>
          );
        })}
        {!list.length && <li className="py-3 text-muted">No {side} prices at your books.</li>}
      </ul>
    </div>
  );
}

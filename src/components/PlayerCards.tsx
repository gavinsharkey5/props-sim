"use client";
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, type OddsFormat } from "@/lib/odds";
import { edgeFade } from "@/lib/edgeFade";
import type { EdgeOpp } from "@/lib/edges";
import type { EvalProp, Side } from "@/lib/evaluate";
import { bookLines, type BookLine, type Rung } from "@/lib/plays";
import type { SlateBase } from "@/lib/data/provider";
import { PickButton, PlacedToggle, Slip, placedKey, usePlaced } from "./edges/common";
import DataStatus from "./DataStatus";
import FitRow from "./FitRow";
import GameStrip from "./GameStrip";
import { UploadBarButton } from "./LoadProjections";
import { countBetFilters, favorFor, passesBet, NO_BET } from "@/lib/betFilters";
import { hitIn, hitLabel, rankRate, recentHit } from "@/lib/recent";
import { marketOrder } from "@/lib/markets";
import ModelChips from "./model/ModelChips";
import AltLadder from "./plays/AltLadder";
import BookLines, { BookChip, BookLinesToggle } from "./plays/BookLines";
import PlayDetails, { betText } from "./plays/PlayDetails";
import AllLines from "./plays/AllLines";
import { EmptyNote, BooksButton, CheckRow, DEFENSE_TIP, Drawer, FairOddsCheck, FiltersButton, MinEdgeBox, NumberRow, PickRow, FilterRow, SortRow, BetFilterRows, FiltersHead, OddsRangeRow, ClearFilters, ToolbarTop, PlayerPhoto, PosMatchup, SideRail, MaxTag, money, stakeTip, type Stake, useRail, PRICE_GRID, TAB_BAR, tabCls } from "./plays/common";
import type { AltStep, LadderRow, MarketRow } from "./PlayerView";
import InjuryTag from "./InjuryTag";
import { LowMinutesLine, LowMinutesTag } from "./LowMinutes";
import Unverified from "./Unverified";
import { IChevronDown } from "./icons";
import { CHIP, cx, favorTint, TeamLogo, TINTS } from "./ui";
import { ICollapseAll, IExpandAll, IFlask, ILadder, IStar } from "./icons";
import { hasStarList } from "@/lib/stars";

/** The parts of the page GridView owns: search, projections, menu and the shared filters. */
export interface CardsChrome { priced: boolean; slate: SlateBase; notice?: React.ReactNode; search: React.ReactNode; tools: React.ReactNode; filters: React.ReactNode; phoneMarket?: React.ReactNode /* the market menu, on every page with markets */; filterCount: number; searching: boolean; clearSearch: () => void }

interface Props extends CardsChrome {
  players: MarketRow[][]; // one list per player, best edge first
  fmt: OddsFormat;
  inEdge: (r: MarketRow) => boolean;
  floorOf: (r: MarketRow) => number; // minimum edge for this market, as a fraction
  stakeOf: (r: MarketRow) => Stake | null;
  toOpp: (r: MarketRow) => EdgeOpp | null;
  altOpp: (a: AltStep) => EdgeOpp;
  rungsFor: (e: EvalProp, side: Side, line: number) => Rung[];
  ladderFor: (playerId: string, marketKey: string) => LadderRow[];
  starIds: Set<string>;
  simulate: (r: MarketRow) => string | null | undefined;
}

type Tab = "plays" | "stars" | "all";
const SORTS = [["edge", "Best Edge"], ["count", "Most Plays"], ["time", "Game Time"], ["player", "Player"], ["team", "Team"]] as const;
type SortKey = (typeof SORTS)[number][0];
const NONE: string[] = [];
const UNVERIFIED_HELP = "Also list passing TDs, interceptions, longest plays, 2+ TDs, kicking and other markets.";
const rowKey = (r: MarketRow) => `${r.e.player.id}|${r.e.market.key}`;

/** Player Cards: each player's plays together, with every other market one click away. */
export default function PlayerCards({ players: given, fmt, inEdge, floorOf, stakeOf, toOpp, altOpp, ladderFor, rungsFor, starIds, simulate, priced, slate, notice, search, searching, clearSearch, tools, filters, phoneMarket, filterCount }: Props) {
  const sport = useApp((s) => s.sport);
  const football = sport !== "NBA";
  const setGrid = useApp((s) => s.setGrid);
  const { threshold: floorPct, atdThreshold, defThreshold } = useApp((s) => s.edgePrefs);
  const atdPct = atdThreshold ?? 0.5, defPct = defThreshold ?? 20;
  const setEdgePrefs = useApp((s) => s.setEdgePrefs);
  const ap = useApp((s) => s.altPrefs);
  const setAltPrefs = useApp((s) => s.setAltPrefs);
  const minOdds = useApp((s) => s.grid.pvMinOdds ?? null);
  const maxOdds = useApp((s) => s.grid.pvMaxOdds ?? null);
  const showFair = useApp((s) => !!s.grid.pvShowFair);
  const unverified = useApp((s) => !!s.grid.pvUnverified);
  const starMin = useApp((s) => s.grid.pvStarMin ?? 2);
  const myStars = useApp((s) => s.grid.pvStars) ?? NONE;
  const hidden = useApp((s) => s.grid.pvHiddenBooksBy?.[s.sport] ?? s.grid.pvHiddenBooks) ?? NONE; // per sport, shared with Plays

  const allMyBooks = useApp((s) => s.settings.myBooks);
  const minLiquidity = useApp((s) => s.edgePrefs.minLiquidity ?? 10);
  const linesOf = (e: EvalProp, side: Side) => bookLines(e, side, { myBooks: allMyBooks.filter((b) => !hidden.includes(b)), minLiquidity, thin: true });

  const bet = useApp((s) => s.grid.pvBet) ?? NO_BET;
  const ranked = useMemo(() => (countBetFilters(bet, sport) ? given.map((rows) => rows
    .filter((r) => passesBet(r.e, r.over ? "over" : "under", r.best?.line ?? r.e.line, bet))
    .map((r) => (r.alts.length ? { ...r, alts: r.alts.filter((a) => passesBet(a.e, a.side, a.line, bet)) } : r))).filter((rows) => rows.length) : given), [given, bet, sport]);

  // no projections: nothing to rank by edge, so markets go in the site's order and players by game time
  const players = useMemo(() => (priced ? ranked : ranked.map((rows) => [...rows].sort((a, b) => marketOrder(a.e.market.key, a.e.player.pos) - marketOrder(b.e.market.key, b.e.player.pos)))), [priced, ranked]);
  const hot = (r: MarketRow) => inEdge(r) || r.alts.length > 0;
  const withPlays = players.filter((rows) => rows.some(inEdge)); // main lines and Anytime TD only: a good alt line alone is not a play
  const stars = players.filter((rows) => starIds.has(rows[0].e.player.id));
  const tabPref = useApp((s) => (s.grid.pvCardTab ?? "plays") as Tab);
  const tab: Tab = searching || (!priced && tabPref === "plays") ? "all" : tabPref; // a search looks through every player, whichever tab was open
  const inTab = tab === "plays" ? withPlays : tab === "stars" ? stars : players;

  const [sortPick, setSortBy] = useState<SortKey>("edge");
  const sortBy: SortKey = !priced && (sortPick === "edge" || sortPick === "count") ? "time" : sortPick;
  const sorts = priced ? SORTS : SORTS.filter(([k]) => k !== "edge" && k !== "count");
  const list = useMemo(() => {
    if (sortBy === "edge") return inTab; // already best edge first
    const val = (rows: MarketRow[]) => (sortBy === "count" ? -rows.filter(inEdge).length : sortBy === "time" ? rows[0].e.game.start : sortBy === "player" ? rows[0].e.player.name : rows[0].e.team.abbr);
    return [...inTab].sort((a, b) => { const x = val(a), y = val(b); return x < y ? -1 : x > y ? 1 : 0; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inTab, sortBy]);

  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  /** What a closed card lists: its plays, plus smaller star edges on the Stars tab. */
  const topRows = (rows: MarketRow[]) => rows.filter((r) => (tab === "plays" ? inEdge(r) : hot(r)) || (tab === "stars" && !r.e.market.binary && r.edge != null && r.edge * 100 >= starMin));
  const top = (rows: MarketRow[]) => { if (!priced) return searching ? rows : rows.slice(0, 4); const t = topRows(rows); return searching && !t.length ? rows : t; }; // a searched player without plays lists every market
  const shownOf = (rows: MarketRow[]) => (open.has(rows[0].e.player.id) ? rows : top(rows));

  const { rail, wide } = useRail();
  const [selKey, setSelKey] = useState<string | null>(null);
  const visible = list.flatMap(shownOf);
  const sel = visible.find((r) => rowKey(r) === selKey && toOpp(r)) ?? (wide ? visible.find((r) => toOpp(r)) : undefined);
  const selOpp = sel && toOpp(sel);
  const sim = sel && priced && simulate(sel);
  const details = sel && selOpp && (
    <PlayDetails key={rowKey(sel)} short fmt={fmt} action={<PickButton o={selOpp} />}
      pl={{ e: sel.e, side: selOpp.side, line: selOpp.line, edge: selOpp.edge, p: selOpp.p, books: [{ book: selOpp.book, odds: selOpp.odds, edge: selOpp.edge }] }}
      lines={sel.e.market.binary || !priced ? undefined : <AllLines rows={ladderFor(sel.e.player.id, sel.e.market.key).filter((l) => l.line >= sel.e.line || sel.alts.some((a) => a.line === l.line))} main={sel.e.line} side0={selOpp.side} fmt={fmt} showFair={showFair} altOpp={altOpp} />}
      link={sim ? <Link href={sim} className="flex items-center gap-1.5 hover:text-fg hover:underline"><IFlask className="h-3.5 w-3.5" />Simulate</Link> : undefined} />
  );

  const resetFilters = () => { setGrid({ pvMinOdds: null, pvMaxOdds: null, phase: "pregame", pvUnverified: false, pvBet: {} }); setAltPrefs({ requireAgree: false }); };
  const nFilters = filterCount + countBetFilters(bet, sport) + (minOdds != null || maxOdds != null ? 1 : 0) + (priced && ap.requireAgree ? 1 : 0) + (sport === "NFL" && unverified ? 1 : 0);
  const allOpen = list.length > 0 && list.every((rows) => open.has(rows[0].e.player.id));
  const TABS = ([
    ["plays", "With Plays", withPlays.length, `Players with a main line at ${floorPct}%+ edge${football ? `, or Anytime TD at ${atdPct}%+` : `, or a defense market at ${defPct}%+`}`],
    ["stars", "Stars", stars.length, `${hasStarList(sport) ? `Your ${sport} star list, plus players you star` : "Top 20% at each position by projection, plus players you star"}.${priced ? ` Also lists edges from ${starMin}%.` : ""}`],
    ["all", "All Players", players.length, "Everyone with a posted line"],
  ] as [Tab, string, number, string][]).filter(([k]) => priced || k !== "plays");

  return (
    <div className="flex items-start gap-5">
      <div className={cx("@container mx-auto -mt-1 min-w-0 flex-1", !rail && "max-w-[1180px]")}>
        <h1 className="sr-only">Player Cards</h1>
        <GameStrip slate={slate} bare toRail={rail} phoneStatus />
        {notice && <div className="mt-4">{notice}</div>}
        <LowMinutesLine slate={slate} listed={list.map((rows) => rows[0].e)} />

        <FitRow className={"mt-3 flex-wrap items-center justify-between gap-3 sm:mt-5"}>
          <div role="tablist" aria-label="Players shown" className={cx("no-scrollbar flex sm:min-w-0 sm:overflow-x-auto", TAB_BAR)}>
            {TABS.map(([k, l, n, t]) => (
              <button key={k} role="tab" aria-selected={tab === k} title={t} onClick={() => { clearSearch(); setGrid({ pvCardTab: k }); }}
                className={tabCls(tab === k)}>
                {k === "stars" && <IStar className="-mt-0.5 mr-1.5 inline h-3.5 w-3.5 text-warn" filled />}{l} <span className={cx("ml-0.5 font-normal tabular-nums", tab === k ? "text-muted" : "text-dim")}>{n}</span>
              </button>
            ))}
          </div>
          <div className={"flex shrink-0 items-center gap-1"}>
          <div className="shrink-0 max-sm:hidden"><DataStatus sport={sport} /></div>
          {list.length > 0 && <button onClick={() => setOpen(allOpen ? new Set() : new Set(list.map((rows) => rows[0].e.player.id)))} aria-label={allOpen ? "Collapse All" : "Expand All"} title={allOpen ? "Collapse All" : "Expand All"} className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-panel hover:text-fg @[520px]:flex">{allOpen ? <ICollapseAll /> : <IExpandAll />}</button>}
          </div>
        </FitRow>

        <div className={cx("bar-cards bar-grow mt-3 flex flex-wrap items-center gap-2", !priced && "bar-free")}>
          <ToolbarTop tools={tools}>{search}</ToolbarTop>
          <PickRow>
            {phoneMarket}
            <BooksButton />
            <UploadBarButton className="sm:hidden" short="hidden" />
          </PickRow>
          <FilterRow empty={!priced && !nFilters}>
          {priced && <MinEdgeBox value={floorPct} info={`Edge is how much a price beats the fair odds. Higher shows stronger bets.${football ? "" : DEFENSE_TIP}`} defense={football ? undefined : { value: defPct, onChange: (v) => setEdgePrefs({ defThreshold: v }) }} onChange={(v) => setEdgePrefs({ threshold: v })} />}
          <FiltersButton className="max-sm:hidden" wide count={nFilters}>
            <FiltersHead count={nFilters} onReset={resetFilters} />
            <SortRow value={sortBy} options={sorts} onChange={setSortBy} />
            <BetFilterRows sport={sport} value={bet} onChange={(v) => setGrid({ pvBet: v })} />
            <OddsRangeRow min={minOdds} max={maxOdds} onChange={(a, b) => setGrid({ pvMinOdds: a, pvMaxOdds: b })} />
            {filters}
            {sport === "NFL" && <CheckRow label={priced ? "Include Unverified Markets" : "Include More Markets"} info={UNVERIFIED_HELP} on={unverified} onChange={(v) => setGrid({ pvUnverified: v })} />}
            {priced && <>{football && <NumberRow label="Minimum Anytime TD Edge" info="Same as Min Edge, but only for Anytime TD." unit="%" step={0.5} value={atdPct} onChange={(v) => setEdgePrefs({ atdThreshold: Math.max(0, v) })} />}</>}
            {priced && <><NumberRow label="Minimum Alt Line Edge" info="Same as Min Edge, but only for alt lines." unit="%" step={2.5} value={ap.threshold} onChange={(v) => setAltPrefs({ threshold: v })} />
            <NumberRow label="Minimum Alt Line Hit Chance" info="Hides alt lines less likely to hit than this." unit="%" step={5} value={ap.minProb} onChange={(v) => setAltPrefs({ minProb: v })} />
            <CheckRow label="Projection Agrees with Alt Line" info="Only alt lines that win if your projection is right." on={ap.requireAgree} onChange={(v) => setAltPrefs({ requireAgree: v })} />
            <NumberRow label="Minimum Edge for Stars" unit="%" step={1} value={starMin} info="On the Stars tab, also shows bets with at least this edge." onChange={(v) => setGrid({ pvStarMin: Math.max(0, v) })} /></>}
          </FiltersButton>
          {priced && <FairOddsCheck on={showFair} onChange={(v) => setGrid({ pvShowFair: v })} />}
          <ClearFilters count={nFilters} onClear={resetFilters} />
          <UploadBarButton className="max-sm:hidden" short={priced ? "@max-[979px]:hidden" : "@max-[803px]:hidden"} />
          </FilterRow>
        </div>

        <div className="mt-4 space-y-3">
          {list.map((rows) => {
            const id = rows[0].e.player.id;
            return <Card key={id} priced={priced} dvpTeams={slate.dvpTeams} rows={rows} shown={shownOf(rows)} closedCount={top(rows).length} open={open.has(id)} onToggle={() => toggle(id)} star={starIds.has(id)} pinned={myStars.includes(id)}
              onStar={() => setGrid({ pvStars: myStars.includes(id) ? myStars.filter((x) => x !== id) : [...myStars, id] })}
              fmt={fmt} showFair={showFair} linesOf={linesOf} rungsFor={rungsFor} altOpp={altOpp} inEdge={inEdge} floorOf={floorOf} stakeOf={stakeOf} toOpp={toOpp} selected={sel ? rowKey(sel) : null} onSelect={(r) => setSelKey(rowKey(r))} />;
          })}
          {!list.length && (
            <div className="rounded-xl bg-panel px-6 py-10 text-center text-sm text-muted">
              <EmptyNote>{players.length ? <>No {tab === "stars" ? "stars" : "players with plays"} match right now. <button onClick={() => setGrid({ pvCardTab: "all" })} className="font-semibold text-fg underline">Show all {players.length}</button></> : <>No players match your search and filters.{nFilters > 0 && <> <button onClick={resetFilters} className="font-semibold text-fg underline">Reset Filters</button></>}</>}</EmptyNote>
            </div>
          )}
        </div>
      </div>

      {rail && (
        <SideRail open={wide} onClose={() => setSelKey(null)}>
          {details && <div className="mb-6">{details}</div>}
          <Slip />
        </SideRail>
      )}
      {!wide && details && <Drawer onClose={() => setSelKey(null)}>{details}</Drawer>}
    </div>
  );
}

/** Bet, edge, best price, stake, buttons. Phones stack these on two lines instead. Each column after the bet is centered, and the widths leave the same space between them. */
const COLS = "@[640px]:grid-cols-[minmax(0,1fr)_72px_222px_44px_98px] @[760px]:grid-cols-[minmax(0,1fr)_92px_222px_64px_108px] @[900px]:grid-cols-[minmax(0,1fr)_120px_222px_84px_118px] @[1080px]:grid-cols-[minmax(0,1fr)_160px_262px_124px_138px]";

/** Without fair odds there is no stake. Wide screens use that space, and some of the bet's, for Last 20, the games against this opponent and its defense rank. */
const FREE_COLS = "@[640px]:grid-cols-[minmax(0,1fr)_72px_222px_98px] @[760px]:grid-cols-[minmax(0,1fr)_52px_52px_48px_56px_222px_104px] @[900px]:grid-cols-[minmax(0,1fr)_68px_68px_68px_76px_222px_112px] @[1080px]:grid-cols-[minmax(0,1fr)_104px_104px_104px_108px_250px_138px]";
const WIDE_ONLY = "hidden text-center @[760px]:block";
const hitTone = (h: { rate: number | null }) => ((h.rate ?? 0) >= 0.6 ? "text-pos" : h.rate == null ? "text-dim" : "text-fg");

interface CardProps extends Pick<Props, "fmt" | "inEdge" | "floorOf" | "stakeOf" | "toOpp" | "altOpp" | "rungsFor"> {
  priced: boolean; dvpTeams: number; rows: MarketRow[]; shown: MarketRow[]; closedCount: number; open: boolean; onToggle: () => void; star: boolean; pinned: boolean; onStar: () => void;
  showFair: boolean; linesOf: (e: EvalProp, side: Side) => BookLine[]; selected: string | null; onSelect: (r: MarketRow) => void;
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
          <h2 className="truncate text-[17px] font-bold leading-snug tracking-[-0.015em] text-strong"><Link href={`/player/${e.player.id}`} className="hover:underline">{e.player.name}</Link> <InjuryTag player={e.player} className="ml-1 align-middle" /></h2>
          <div className="text-[13px] leading-snug text-muted"><PosMatchup e={e} /><LowMinutesTag e={e} className="ml-1.5" /></div>
          {e.game.sport === "NFL" && <ModelChips name={e.player.name} team={e.team.abbr} pos={e.player.pos} opp={e.opp.abbr} className="mt-0.5" />}
        </div>
        {placed && <span className="shrink-0 text-[12px] font-semibold text-up">✓ Bet placed</span>}
        <button onClick={onStar} aria-pressed={pinned} aria-label={pinned ? `Remove ${e.player.name} from your stars` : `Star ${e.player.name}`} title={pinned ? "Remove from your stars" : star ? "Already a star. Click to keep it on your list" : "Mark as a star"}
          className={cx("shrink-0 rounded-lg px-2 py-1 text-[17px] leading-none", pinned ? "text-warn" : star ? "text-warn/50" : "text-dim hover:text-warn")}>{star ? "★" : "☆"}</button>
      </header>
      {shown.length > 0 && <div aria-hidden className={cx("-mx-2 hidden gap-x-3.5 @[640px]:gap-x-2.5 @[760px]:gap-x-3.5 px-2 pb-1 text-[11px] font-medium leading-none text-dim @[640px]:grid", row.priced ? COLS : FREE_COLS)}>
        <span>Bet</span><span className="text-center">{!row.priced ? "Last 10" : row.showFair ? "Fair Odds" : "Edge"}</span>
        {!row.priced && <><span className={WIDE_ONLY}>Last 20</span>
          <span className="-my-1 hidden items-center justify-center gap-1 @[760px]:flex" title={`vs ${e.opp.name}`}>vs <TeamLogo team={e.opp} size={16} /></span>
          <span className={WIDE_ONLY} title={`Rank against ${e.player.pos}: 1 = toughest, ${row.dvpTeams} = softest. Green is good for this bet, red is bad`}>Defense</span></>}
        <span className="text-center">Best Price</span>{row.priced && <span className="text-center">Stake</span>}
      </div>}
      <ul>{shown.map((r) => <MarketLine star={star} key={r.e.prop.id} r={r} {...row} selected={selected === rowKey(r)} onSelect={() => onSelect(r)} />)}</ul>
      {more > 0 && <button onClick={onToggle} aria-expanded={open} className="w-full border-t border-line py-2.5 text-left text-[13px] font-medium text-muted hover:text-fg">{open ? "Show Fewer" : closedCount ? `${more} More ${more === 1 ? "Market" : "Markets"}` : `No Plays. Show ${more} ${more === 1 ? "Market" : "Markets"}`}</button>}
    </section>
  );
}

/** Color of the best alt edge: strong green from 50%, light green from 35%, yellow below that. */
const altTint = (edge: number) => TINTS[edge >= 0.5 ? 0 : edge >= 0.35 ? 1 : 2];

/** The ladder under a card row. It opens on the side with the best alt line; Over and Under show only when both have one. */
function CardLadder({ id, r, fmt, showFair, rungsFor, altOpp }: { id: string; r: MarketRow } & Pick<CardProps, "fmt" | "showFair" | "rungsFor" | "altOpp">) {
  const best = (alts: AltStep[]) => alts.reduce((a, b) => (b.edge > a.edge ? b : a));
  const [side, setSide] = useState<Side>(() => best(r.alts).side);
  const both = r.alts.some((a) => a.side === "over") && r.alts.some((a) => a.side === "under");
  const at = both ? side : r.alts[0].side; // a refresh can drop one side's alt lines
  const alts = r.alts.filter((a) => a.side === at);
  const shortest = at === "over" ? Math.min(...alts.map((a) => a.line)) : Math.max(...alts.map((a) => a.line)); // so every counted alt line is on the ladder
  return (
    <div className="col-span-full">
      {both && (
        <div role="tablist" aria-label="Side" className="flex gap-1 pt-1" onClick={(ev) => ev.stopPropagation()}>
          {(["over", "under"] as Side[]).map((s) => <button key={s} role="tab" aria-selected={at === s} onClick={() => setSide(s)} className={cx("h-7 rounded-md px-2.5 text-[13px] font-semibold capitalize", at === s ? "bg-line text-strong" : "text-muted hover:text-fg")}>{s}</button>)}
        </div>
      )}
      <AltLadder key={at} id={id} rungs={rungsFor(r.e, at, shortest)} side={at} line={best(alts).line} main={r.e.line} fmt={fmt} showFair={showFair}
        toOpp={(pl) => altOpp({ e: pl.e, side: pl.side, line: pl.line, book: pl.books[0].book, odds: pl.books[0].odds, edge: pl.edge, p: pl.p, books: 1 })} />
    </div>
  );
}

/** One market on a card, laid out like a row on Plays. */
function MarketLine({ r, priced, dvpTeams, star, fmt, showFair, linesOf, rungsFor, altOpp, inEdge, floorOf, stakeOf, toOpp, selected, onSelect }: { r: MarketRow; selected: boolean; onSelect: () => void } & Pick<CardProps, "priced" | "dvpTeams" | "star" | "fmt" | "showFair" | "linesOf" | "rungsFor" | "altOpp" | "inEdge" | "floorOf" | "stakeOf" | "toOpp">) {
  const o = toOpp(r), st = stakeOf(r), good = inEdge(r);
  const fade = !priced || showFair || good || r.offLine ? undefined : edgeFade(r.edge, floorOf(r)); // amber to green as it nears the minimum
  const isPlaced = usePlaced();
  const key = o && placedKey(r.e.prop.id, o.side, o.line);
  const side: Side = r.over ? "over" : "under";
  const [open, setOpen] = useState<"books" | "ladder" | null>(null); // one at a time
  const id = useId();
  const lines = linesOf(r.e, side);
  const fair = r.fair != null ? formatOdds(r.fair, fmt) : "—";
  const line = r.best?.line ?? r.e.line;
  const hit = recentHit(r.e, line, side);
  const favor = favorFor(r.e, side);
  // one or two good games against a team prove little, so that column only turns green from 5 games
  const wide = priced ? [] : [
    { key: "l20", h: hitIn(r.e.last20, r.e.market, line, side), of: (n: number) => `the last ${n} games` },
    { key: "opp", h: hitIn(r.e.vsOpp, r.e.market, line, side), of: (n: number) => `${n} ${n === 1 ? "game" : "games"} against ${r.e.opp.name}, this season and last` },
  ];
  const bestAlt = Math.max(...r.alts.map((a) => a.edge));
  const pl = { e: r.e, side, line: r.best?.line ?? r.e.line, edge: 0, p: 0, books: [] };
  const bet = betText(pl, true), betFull = betText(pl); // "o26.5 …" on screen, "Over 26.5 …" on hover and for screen readers
  return (
    <li onClick={o ? onSelect : undefined}
      className={cx("-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 @[640px]:gap-x-2.5 @[760px]:gap-x-3.5 gap-y-1 border-t border-line px-2 py-2.5", priced ? COLS : FREE_COLS,
        o && "cursor-pointer", selected ? "rounded-lg bg-panel-2" : o && "hover:bg-panel-2/50")}>
      <div className="min-w-0">
        {o ? <button aria-label={betFull} title={betFull} className={cx("text-left text-[15px] font-semibold leading-snug", good ? "text-strong" : "text-fg")}>{bet}</button> : <span title={betFull} className="text-[15px] font-semibold text-fg">{bet}</span>}
        <Unverified e={r.e} line={r.best?.line} className="ml-2 text-[12px]" />
        <div className="text-[12.5px] leading-snug text-dim">
          {r.e.projection != null && <>Proj {r.e.market.binary ? `${(r.e.projection * 100).toFixed(0)}%` : r.e.projection.toFixed(2)}</>}
          {r.alts.length > 0 && <>{r.e.projection != null && " · "}<button aria-expanded={open === "ladder"} aria-controls={open === "ladder" ? id : undefined} aria-label={`${open === "ladder" ? "Hide" : "Show"} the alt line ladder for ${r.e.player.name} ${r.e.market.label}: ${r.alts.length} at your minimum, best edge ${formatPct(bestAlt, 1)}`} title={`${r.alts.length} Alt ${r.alts.length === 1 ? "Line" : "Lines"}, best edge ${formatPct(bestAlt, 1)}. Click to ${open === "ladder" ? "hide" : "see"} the ladder`}
            onClick={(ev) => { ev.stopPropagation(); setOpen(open === "ladder" ? null : "ladder"); }} className="ml-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-md py-0.5 align-middle font-semibold text-muted hover:text-fg">
            <ILadder className={cx("h-5 w-5", star && "text-warn drop-shadow-[0_0_4px_var(--color-warn)]")} />{r.alts.length}<span className={cx("rounded-md px-1.5 tabular-nums", altTint(bestAlt))}>{formatPct(bestAlt, 1)}</span><IChevronDown className={cx("h-3.5 w-3.5 transition-transform", open === "ladder" && "rotate-180")} />
          </button></>}
        </div>
      </div>
      <div className={cx("text-right text-[18px] font-bold tabular-nums tracking-[-0.02em] @[640px]:text-center", !priced ? hitTone(hit) : showFair ? "text-strong" : good ? "text-pos" : "text-muted")} style={fade ? { color: fade } : undefined} title={!priced ? `Hit in ${hit.hits} of the last ${hit.n} games` : showFair ? `${formatPct(r.edge)} edge` : `Fair ${fair}`}>
        {!priced ? hitLabel(hit) : showFair ? fair : r.edge != null ? formatPct(r.edge, 1) : "—"}
      </div>
      {wide.map(({ key: k, h, of }) => (
        <div key={k} className={cx(WIDE_ONLY, "text-[18px] font-bold tabular-nums tracking-[-0.02em]", hitTone(k === "opp" && h.n ? { rate: rankRate(h) ?? 0 } : h))} title={h.n ? `Hit in ${h.hits} of ${of(h.n)}` : k === "opp" ? `No games against ${r.e.opp.name} this season or last` : "No game history"}>{hitLabel(h)}</div>
      ))}
      {!priced && <div className={cx(WIDE_ONLY, "text-[14px]")}>{r.e.dvpRank == null ? <span className="text-dim" title="No defense rank for this market">—</span>
        : <span title={`${r.e.opp.name} ranks ${r.e.dvpRank} of ${dvpTeams} against ${r.e.player.pos} (1 = toughest, ${dvpTeams} = softest)`} className={cx(CHIP, "tabular-nums", favorTint(favor))}>{r.e.dvpRank}</span>}</div>}
      <div className={cx("flex min-w-0 items-center gap-2", PRICE_GRID)}>
        {r.best ? <><b className="text-[16px] font-bold tabular-nums text-strong @[640px]:text-right">{formatOdds(r.best.odds, fmt)}</b><BookChip book={r.best.book} money={r.best.money} open={open === "books"} id={id} label={`${r.e.player.name} ${r.e.market.label}`} onToggle={lines.length > 0 ? () => setOpen(open === "books" ? null : "books") : undefined} /></> : <span className={cx("text-dim", !lines.length && "@[640px]:col-span-2 @[640px]:text-center")}>No price</span>}
        {!r.best && lines.length > 0 && <span className="flex justify-end"><BookLinesToggle open={open === "books"} id={id} label={`${r.e.player.name} ${r.e.market.label}`} onToggle={() => setOpen(open === "books" ? null : "books")} /></span>}
      </div>
      {priced && <div className="hidden text-center text-[14px] font-semibold tabular-nums text-muted @[640px]:block" title={st ? stakeTip(st) : "Below your minimum edge, so no stake is suggested"}>{st ? money(st.amt) : ""}{st?.max && <MaxTag />}</div>}
      <div className="flex items-center justify-end gap-1.5" onClick={(ev) => ev.stopPropagation()}>
        {o && key && <>{((r.edge ?? 0) > 0 || o.est || isPlaced(key)) && <PickButton o={o} compact />}<PlacedToggle k={key} /></>}
      </div>
      {open === "ladder" && r.alts.length > 0 && <CardLadder id={id} r={r} fmt={fmt} showFair={showFair} rungsFor={rungsFor} altOpp={altOpp} />}
      {open === "books" && lines.length > 0 && <BookLines id={id} e={r.e} side={side} lines={lines} fmt={fmt} showFair={showFair} />}
    </li>
  );
}

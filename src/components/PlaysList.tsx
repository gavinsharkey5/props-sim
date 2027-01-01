"use client";
import { useId, useMemo, useState } from "react";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import type { EvalProp } from "@/lib/evaluate";
import { countBetFilters, NO_BET } from "@/lib/betFilters";
import { PickButton, PlacedToggle, Slip, placedKey, usePlaced } from "./edges/common";
import { oddsKey, sortRows, type Getters } from "./sortable";
import { atdStake, isAtdYes } from "@/lib/atd";
import { capStake } from "@/lib/betLimits";
import { BookBadge, GameMark, Liquidity, cx, fmtDay, fmtTime } from "./ui";
import { BOOK_BY_KEY } from "@/lib/types";
import { EmptyNote, AgreesFairIcons, BooksButton, CheckRow, ChoiceRow, DEFENSE_TIP, Drawer, FiltersButton, GroupPick, InfoTip, MinEdgeBox, NumberRow, PickRow, FilterRow, SortRow, BetFilterRows, FiltersHead, OddsRangeRow, ToolbarTop, PlayerPhoto, PosMatchup, SideRail, StarsCheck, ToggleButton, MaxTag, money, stakeTip, type Stake, useRail, PRICE_GRID, TAB_BAR, tabCls } from "./plays/common";
import { IAltLadder, IChevronDown, ICollapseAll, IExpandAll, IFootball, IGoal, IHand, ILadder, IMainHouse, IRun } from "./icons";
import DataStatus from "./DataStatus";
import FitRow from "./FitRow";
import GameStrip from "./GameStrip";
import { usePlayerPopup } from "./board/PlayerBoard";
import AltLadder from "./plays/AltLadder";
import BookLines, { BookChip, BookLinesToggle } from "./plays/BookLines";
import PlayDetails, { betText } from "./plays/PlayDetails";
import type { SlateBase } from "@/lib/data/provider";
import LoadProjections, { UploadBarButton } from "./LoadProjections";
import ModelChips from "./model/ModelChips";
import InjuryTag from "./InjuryTag";
import { LowMinutesLine, LowMinutesTag } from "./LowMinutes";
import Unverified from "./Unverified";
import { hasStarList } from "@/lib/stars";
import { atdBelowFloor, isTdFile, playsOptions, splitPlays, type PlaysGroupBy } from "@/lib/playsPage";

const NONE: string[] = [];

import { ALT_RUNGS, bookLines, collectPlays, ladderRungs, type BookLine, type Play, type Rung } from "@/lib/plays";
export { collectPlays, type Play } from "@/lib/plays";

const edgeCls = (x: number) => (x >= 0.5 ? "text-up" : x > 0 ? "text-pos" : "text-muted");

import { groupOf, type PlayGroup } from "@/lib/markets";
export { groupOf, type PlayGroup };

/** Tabs and sections, in the order they're drawn. */
const FB_GROUPS: [PlayGroup, string][] = [["all", "All"], ["pass", "Passing"], ["rush", "Rushing"], ["rec", "Receiving"], ["td", "Anytime TD"], ["other", "Other"]];
const NBA_GROUPS: [PlayGroup, string][] = [["all", "All"], ["pts", "Points"], ["reb", "Rebounds"], ["ast", "Assists"], ["threes", "Threes"], ["combos", "Combos"], ["defense", "Defense"], ["other", "Other"]];
const GROUP_ICON: Partial<Record<PlayGroup, typeof IRun>> = { pass: IFootball, rush: IRun, rec: IHand, td: IGoal };

const SORTS = [["edge", "Best Edge"], ["price", "Longest Odds"], ["stake", "Biggest Stake"], ["time", "Game Time"], ["player", "Player"], ["team", "Team"], ["market", "Market"], ["placed", "Not Placed First"]] as const;
type SortKey = (typeof SORTS)[number][0];
const GROUP_BY: [PlaysGroupBy, string][] = [["market", "Market"], ["game", "Game"], ["book", "Book"], ["time", "Game Time"]];
const ASC: SortKey[] = ["time", "player", "team", "market", "placed"];

const ODDS_FORMATS = [["american", "US"], ["decimal", "Dec"], ["implied", "%"]] as const;
const playKey = (pl: Play) => `${pl.e.prop.id}|${pl.side}|${pl.line}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * `priced`: something on the slate has fair odds (checked before search and filters, so "no matches" isn't mistaken for "no projections").
 * `tools`: search, projections and the page menu. `filters`: the shared filters (live games), shown inside the Filters button; `filterCount` is how many of those are on. `phoneMarket`: the market menu.
 */
export default function PlaysList({ evals, fmt, priced, slate, notice, search, tools, filters, phoneMarket, filterCount }: {
  evals: EvalProp[]; fmt: OddsFormat; priced: boolean; slate: SlateBase; notice?: React.ReactNode; search: React.ReactNode; tools: React.ReactNode; filters: React.ReactNode; phoneMarket?: React.ReactNode; filterCount: number;
}) {
  const floorPct = useApp((s) => s.edgePrefs.threshold);
  const setEdgePrefs = useApp((s) => s.setEdgePrefs);
  const alts = useApp((s) => s.grid.playsAlts ?? true); // alt ladders on unless switched off
  const setGrid = useApp((s) => s.setGrid);
  const allMyBooks = useApp((s) => s.settings.myBooks);
  const hidden = useApp((s) => s.grid.pvHiddenBooksBy?.[s.sport] ?? s.grid.pvHiddenBooks) ?? NONE; // per sport, shared with Player Cards
  const minOdds = useApp((s) => s.grid.pvMinOdds ?? null);
  const maxOdds = useApp((s) => s.grid.pvMaxOdds ?? null);
  const kellyMult = useApp((s) => s.settings.kellyFraction);
  const sport = useApp((s) => s.sport);
  const atdPct = useApp((s) => s.edgePrefs.atdThreshold ?? 0.5);
  const defPct = useApp((s) => s.edgePrefs.defThreshold ?? 20);
  const showFair = useApp((s) => !!s.grid.playsFair);
  const football = sport !== "NBA";
  const negAtd = useApp((s) => isTdFile(s.projectionSets.find((x) => x.id === s.activeSet[sport]))) && football; // Chris Wecht's file: every player in it shows, negative edges too
  const flatStakes = useApp((s) => s.settings.flatStakes);
  const setSettings = useApp((s) => s.setSettings);
  const unit = flatStakes?.[sport] ?? 20;
  const limits = useApp((s) => s.settings.betLimits);
  /** Suggested stake: 1u on main and alt lines; Anytime TD Yes follows the ATD stake table. Never above your limit at the book. */
  const stakeOf = (pl: Play) => {
    const atd = isAtdYes(pl.e.market.key, pl.side);
    return { ...capStake(atd ? atdStake(pl.books[0].odds, pl.edge) : unit, limits, sport, pl.books[0].book), atd };
  };
  const myBooks = useMemo(() => allMyBooks.filter((b) => !hidden.includes(b)), [allMyBooks, hidden]);

  const agree = useApp((s) => s.grid.playsAgree ?? false);
  const minLiquidity = useApp((s) => s.edgePrefs.minLiquidity ?? 10);
  const altMax = useApp((s) => s.grid.playsAltMax ?? 400);
  const myStars = useApp((s) => s.grid.pvStars) ?? NONE;
  /** ★ beside Alt Lines: your star list plus players you starred, overs only. Only for sports with a star list. */
  const altStars = useApp((s) => !!s.grid.playsAltStars) && hasStarList(sport);
  const bet = useApp((s) => s.grid.pvBet) ?? NO_BET; // shared with Player Cards, Ladders and Parlays
  const opts = useMemo(
    () => playsOptions({ sport, myBooks, floorPct, atdPct, defPct, minLiquidity, minOdds, maxOdds, agree, bet, alts, altMax, altStars, myStars }),
    [sport, myBooks, floorPct, atdPct, defPct, minLiquidity, minOdds, maxOdds, agree, bet, alts, altMax, altStars, myStars],
  );
  const plays = useMemo(() => collectPlays(evals, opts.main), [evals, opts]);
  const altPlays = useMemo(() => (opts.alt ? collectPlays(evals, opts.alt) : []), [evals, opts]);
  const negPlays = useMemo(() => (negAtd ? atdBelowFloor(evals, opts.main) : []), [evals, opts, negAtd]);
  const groupPref = useApp((s) => (s.grid.playsGroup ?? "all") as PlayGroup);
  const groupBy = useApp((s) => s.grid.playsGroupBy ?? "market");
  const counts = useMemo(() => {
    const c: Partial<Record<PlayGroup, number>> = {};
    for (const pl of [...plays, ...altPlays]) for (const g of ["all", groupOf(pl.e.market.key)] as const) c[g] = (c[g] ?? 0) + 1;
    return c;
  }, [plays, altPlays]);
  const groups = (football ? FB_GROUPS : NBA_GROUPS).filter(([g]) => g !== "other" || counts.other);
  const group: PlayGroup = groups.some(([g]) => g === groupPref) ? groupPref : "all"; // the saved tab can belong to another sport
  const inGroup = (pl: Play) => group === "all" || groupOf(pl.e.market.key) === group;
  const shownPlays = plays.filter(inGroup);
  const shownAlts = altPlays.filter(inGroup);
  const groupLabel = groups.find(([g]) => g === group)?.[1] ?? "";

  const toOpp = (pl: Play): EdgeOpp => ({
    key: `${pl.e.prop.id}|${pl.side}|${pl.line}`, e: pl.e, side: pl.side, line: pl.line, book: pl.books[0].book, odds: pl.books[0].odds,
    edge: pl.edge, p: pl.p, kelly: kellyFraction(pl.books[0].odds, pl.p) * kellyMult, altCount: 0, label: oppLabel(pl.e, pl.side, pl.line), bookCount: pl.books.length,
  });

  const [sortBy, setSortBy] = useState<SortKey>("edge");
  const isPlaced = usePlaced();
  const getters: Getters<Play> = {
    edge: (pl) => pl.edge, price: (pl) => oddsKey(pl.books[0]?.odds), stake: (pl) => stakeOf(pl).amt, time: (pl) => pl.e.game.start,
    player: (pl) => pl.e.player.name, team: (pl) => pl.e.team.abbr, market: (pl) => pl.e.market.label, placed: (pl) => (isPlaced(placedKey(pl.e.prop.id, pl.side, pl.line)) ? 1 : 0),
  };
  const order = (list: Play[]) => sortRows(list, getters, { key: sortBy, dir: ASC.includes(sortBy) ? 1 : -1 });
  // sections in the order they're drawn, so the first row on screen is the one the panel opens on
  const split = (list: Play[]): Section[] => {
    const l = order(list);
    if (groupBy !== "market") return splitPlays(l, groupBy).map((x) => ({ ...x, ...sectionTitle(x.plays[0], groupBy, slate) }));
    if (group !== "all") return l.length ? [{ key: "all", label: null, plays: l }] : [];
    return groups.map(([g, label]) => ({ key: g, label, plays: l.filter((pl) => groupOf(pl.e.market.key) === g) })).filter((x) => x.plays.length);
  };
  const mainSections = split(shownPlays), altSections = split(shownAlts);
  const negSections: Section[] = group !== "all" && group !== "td" ? [] : groupBy === "market" ? (negPlays.length ? [{ key: "neg", label: null, plays: order(negPlays) }] : []) : split(negPlays);
  const shownNeg = negSections.flatMap((x) => x.plays); // not plays: left out of the counts and the total stake
  const listed = [...mainSections, ...altSections].flatMap((x) => x.plays), every = [...listed, ...shownNeg];
  // sections start collapsed; the open ones are remembered, separately for main lines, alt lines and touchdowns under the minimum
  const opened = useApp((s) => s.grid.playsOpen) ?? NONE;
  const fold = (part: "main" | "alt" | "neg", x: Section) => {
    const k = `${part}:${x.key}`;
    return { open: !x.label || opened.includes(k), onToggle: () => setGrid({ playsOpen: opened.includes(k) ? opened.filter((o) => o !== k) : [...opened, k] }) };
  };
  const foldKeys = [...mainSections.filter((x) => x.label).map((x) => `main:${x.key}`), ...negSections.filter((x) => x.label).map((x) => `neg:${x.key}`), ...altSections.filter((x) => x.label).map((x) => `alt:${x.key}`)];
  const allOpen = foldKeys.length > 0 && foldKeys.every((k) => opened.includes(k));
  const toggleAll = () => setGrid({ playsOpen: allOpen ? opened.filter((k) => !foldKeys.includes(k)) : [...new Set([...opened, ...foldKeys])] });
  const firstOpen = [...mainSections.filter((x) => fold("main", x).open), ...altSections.filter((x) => fold("alt", x).open)][0]?.plays[0];
  const mainPlays = mainSections.flatMap((x) => x.plays), nAlts = listed.length - mainPlays.length; // alt lines are extra ways to bet the same players, so they stay out of the headline
  const total = mainPlays.reduce((t, pl) => t + stakeOf(pl).amt, 0);

  const { rail, wide } = useRail();
  const [selKey, setSelKey] = useState<string | null>(null);
  // wide screens always show a play in the panel; smaller ones open it on a click
  const sel = every.find((pl) => playKey(pl) === selKey) ?? (wide ? firstOpen ?? every[0] : undefined);
  const byMarket = useMemo(() => {
    const m = new Map<string, EvalProp[]>();
    for (const e of evals) { const k = `${e.player.id}|${e.market.key}`; const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); }
    return m;
  }, [evals]);
  /** What a row's arrow opens: each book's main line, or every rung for an alt line. */
  const booksOf = (pl: Play) => bookLines(pl.e, pl.side, { myBooks, minLiquidity, thin: true });
  const rungsOf = (pl: Play) => ladderRungs(byMarket.get(`${pl.e.player.id}|${pl.e.market.key}`) ?? [], pl.side, pl.line, { myBooks, minLiquidity, thin: true });
  const { openPlayer, popup } = usePlayerPopup();
  const row = { fmt, showFair, booksOf, rungsOf, stakeOf, toOpp, selected: sel ? playKey(sel) : null, onSelect: (pl: Play) => setSelKey(playKey(pl)),
    onPlayer: (pl: Play) => openPlayer({ id: pl.e.player.id, market: pl.e.market.key, line: pl.line, side: pl.side }) };
  const details = sel && <PlayDetails key={playKey(sel)} short pl={sel} fmt={fmt} action={<PickButton o={toOpp(sel)} />} />;

  const resetFilters = () => setGrid({ pvMinOdds: null, pvMaxOdds: null, phase: "pregame", pvBet: {} });
  const nFilters = filterCount + countBetFilters(bet, sport) + (minOdds != null || maxOdds != null ? 1 : 0);

  return (
    <div className="flex items-start gap-5">
      <div className={cx("@container mx-auto -mt-1 min-w-0 flex-1", !rail && "max-w-[1180px]")}>
        <h1 className="sr-only">{sport} Plays</h1>
        <GameStrip slate={slate} bare toRail={rail} />
        {notice && <div className="mt-4">{notice}</div>}
        {priced && <LowMinutesLine slate={slate} listed={every.map((pl) => pl.e)} />}

        <div className="mt-3 flex items-center gap-2 sm:mt-5">
          <div role="tablist" aria-label="Market group" className={cx("no-scrollbar flex min-w-0 overflow-x-auto", TAB_BAR)}>
            {groups.map(([g, l]) => {
              const Icon = GROUP_ICON[g];
              return (
              <button key={g} role="tab" aria-selected={group === g} onClick={() => setGrid({ playsGroup: g })}
                className={cx("flex items-center gap-1.5", tabCls(group === g))}>
                {Icon && <Icon className="h-4 w-4 shrink-0" />}
                {l}
                <span className={cx("font-normal tabular-nums", group === g ? "text-muted" : "text-dim")}>{counts[g] ?? 0}</span>
              </button>
              );
            })}
          </div>
          {/* an on/off switch, not another tab: the line sets it apart. Phones have it in Filters */}
          <div className="flex shrink-0 items-center gap-2 max-sm:hidden">
            <span aria-hidden className="h-5 w-px bg-line-2" />
            <ToggleButton compact icon={<ILadder />} label="Alt Lines" title="Show alt lines" on={alts} onChange={(v) => setGrid({ playsAlts: v })} />
          </div>
        </div>

        <div className="bar-cards bar-grow mt-3 flex flex-wrap items-center gap-2">
          <ToolbarTop tools={tools}>{search}</ToolbarTop>
          <PickRow>
            {phoneMarket}
            {priced && <GroupPick value={groupBy} options={GROUP_BY} onChange={(v) => setGrid({ playsGroupBy: v })} />}
            {priced && <UploadBarButton className="sm:hidden" short="hidden" />}
          </PickRow>
          <FilterRow>
          <MinEdgeBox value={floorPct} info={`Edge is how much a price beats the fair odds. Higher shows stronger bets.${football ? "" : DEFENSE_TIP}`} defense={football ? undefined : { value: defPct, onChange: (v) => setEdgePrefs({ defThreshold: v }) }} onChange={(v) => setEdgePrefs({ threshold: v })} />
          <BooksButton />
          <FiltersButton wide count={nFilters} phoneCount={nFilters + (agree ? 1 : 0) + (alts ? 0 : 1)}>
            <FiltersHead count={nFilters} onReset={resetFilters} />
            <SortRow value={sortBy} options={SORTS} onChange={setSortBy} />
            {priced && <SortRow phone label="Group By" value={groupBy} options={GROUP_BY} onChange={(v) => setGrid({ playsGroupBy: v })} />}
            <BetFilterRows sport={sport} value={bet} onChange={(v) => setGrid({ pvBet: v })} />
            <OddsRangeRow min={minOdds} max={maxOdds} onChange={(a, b) => setGrid({ pvMinOdds: a, pvMaxOdds: b })} />
            {filters}
            {football && <NumberRow label="Minimum Anytime TD Edge" info="Same as Min Edge, but only for Anytime TD." unit="%" step={0.5} value={atdPct} onChange={(v) => setEdgePrefs({ atdThreshold: Math.max(0, v) })} />}
            <NumberRow label={`1 Unit for ${sport}`} info={`Your normal bet size.${football ? " Anytime TD stakes are set separately." : ""}`} unit="$" before step={5} value={unit} onChange={(v) => setSettings({ flatStakes: { ...flatStakes, [sport]: Math.max(1, v || 1) } })} />
            <ChoiceRow label="Odds Format" value={fmt} options={ODDS_FORMATS} onChange={(v) => setSettings({ oddsFormat: v })} />
            <NumberRow label="Minimum Liquidity" unit="$" before step={10} value={minLiquidity} info="Exchange prices with less money than this are never picked as the best price. Opened lists still show them." onChange={(v) => setEdgePrefs({ minLiquidity: Math.max(0, v) })} />
            <CheckRow phone label="Projection Agrees" info="Only bets that win if your projection is right." on={agree} onChange={(v) => setGrid({ playsAgree: v })} />
            <CheckRow phone label="Show Alt Lines" info="Also lists bets at lines other than the main one." on={alts} onChange={(v) => setGrid({ playsAlts: v })} />
            {alts && <NumberRow label="Longest Alt Odds" unit="+" before step={50} value={altMax} info="Hides an alt line when every book is above this. Listed lines always show the best price." onChange={(v) => setGrid({ playsAltMax: Math.max(100, v || 100) })} />}
          </FiltersButton>
          <AgreesFairIcons agree={agree} fair={showFair} onAgree={(v) => setGrid({ playsAgree: v })} onFair={(v) => setGrid({ playsFair: v })} />
          {priced && <UploadBarButton className="max-sm:hidden" short="@max-[979px]:hidden" />}
          </FilterRow>
        </div>

        {!priced ? (
          <>
            <div className="mb-3 mt-3 flex justify-end"><DataStatus sport={sport} /></div>
            <LoadProjections />
          </>
        ) : (
          <>
            <section aria-label="Plays" className={CARD}>
              <FitRow className={HEAD}>
                <h2 className="whitespace-nowrap text-[17px] font-bold tracking-[-0.015em] text-strong" title={`Plays at ${floorPct}%+ edge${football ? `, ${atdPct}%+ on Anytime TD` : `, ${defPct}%+ on defense`}. Change it with Min Edge.`}>{mainPlays.length} {mainPlays.length === 1 ? "Play" : "Plays"}</h2>
                <DataStatus sport={sport} />
                {mainPlays.length > 0 && <span className={cx("ml-auto flex items-baseline gap-2 whitespace-nowrap text-[13px] text-muted", !foldKeys.length && "pr-7")}><span><span className="max-sm:hidden">Total </span>Stake</span><b className="text-[15px] font-bold tabular-nums text-strong">{money(total)}</b></span>}
                {/* opens and closes the lists in every card below. One market's tab has nothing to fold */}
                {foldKeys.length > 0 && <button type="button" onClick={toggleAll} aria-label={allOpen ? "Collapse All" : "Expand All"} title={allOpen ? "Collapse All" : "Expand All"}
                  className={cx("-mr-1.5 flex h-8 shrink-0 items-center justify-end gap-1 whitespace-nowrap rounded-md px-1.5 text-[10px] font-medium text-dim hover:bg-panel-2 hover:text-fg max-sm:-ml-1", !mainPlays.length && "ml-auto")}>
                  {allOpen ? <ICollapseAll className="h-3.5 w-3.5" /> : <IExpandAll className="h-3.5 w-3.5" />}<span className="max-sm:hidden">{allOpen ? "Collapse All" : "Expand All"}</span>
                </button>}
              </FitRow>
              {mainSections.map((x) => <PlaySection key={x.key} s={x} {...fold("main", x)} {...row} />)}
              {mainSections.length === 0 && (
                <p className="border-t border-line px-3 py-8 text-center text-sm text-muted">
                  <EmptyNote>No {group !== "all" ? `${groupLabel} ` : ""}plays at {group === "defense" ? defPct : floorPct}%+ edge{football ? ` (${atdPct}%+ on Anytime TD)` : group === "all" ? ` (${defPct}%+ on defense)` : ""} right now. Try a lower Min Edge{agree ? ", or turn off Projection agrees" : ""}.{nFilters > 0 && <> <button onClick={resetFilters} className="font-semibold text-fg underline">Reset Filters</button></>}</EmptyNote>
                </p>
              )}
            </section>
            {negAtd && (group === "all" || group === "td") && (
              <section aria-label="Anytime TDs under your minimum edge" className={CARD}>
                <FitRow className={HEAD}>
                  <h2 className="flex items-center gap-1 whitespace-nowrap text-[17px] font-bold tracking-[-0.015em] text-strong">{shownNeg.length} ATD Under {atdPct}% Edge <InfoTip label="ATD under your minimum edge" text="Anytime TDs the file projects that are under your minimum edge at today's prices. Stakes come from your Anytime TD table; negative edges use its first column (under 20%). Not counted in Plays or Total Stake." /></h2>
                </FitRow>
                {shownNeg.length > 0 ? negSections.map((x) => <PlaySection key={x.key} s={x} noun="ATD" {...fold("neg", x)} {...row} />)
                  : <p className="border-t border-line px-3 py-8 text-center text-sm text-muted">No Anytime TDs under {atdPct}% edge right now.</p>}
              </section>
            )}
            {alts && (altSections.length > 0 || altStars) && (
              <section aria-label="Alt lines" className={CARD}>
                <FitRow className={HEAD}>
                  <h2 className="flex items-center gap-1 whitespace-nowrap text-[17px] font-bold tracking-[-0.015em] text-strong">{nAlts} Alt {nAlts === 1 ? "Line" : "Lines"} <InfoTip label="Alt lines" text={`Up to ${ALT_RUNGS[sport]} rungs from the main line: ${football ? "10 yards each (25 for passing), or 1 catch" : "main 5.5 goes up to 7.5"}. +${altMax} or shorter, each at its best price. One per player and bet.`} /></h2>
                  {hasStarList(sport) && <StarsCheck on={altStars} onChange={(v) => setGrid({ playsAltStars: v })} />}
                </FitRow>
                {altSections.map((x) => <PlaySection key={x.key} s={x} {...fold("alt", x)} {...row} />)}
                {altSections.length === 0 && <p className="border-t border-line px-3 py-8 text-center text-sm text-muted">None of your stars have an alt over right now. Uncheck the star to see every alt line.</p>}
              </section>
            )}
          </>
        )}
        <div>
          <p className="mt-6 text-[12px] text-dim">One play per bet: overlapping markets show only the best edge.{football ? " QB rushing yards are left out: Unabated has no fair price to check them against. Anytime TD uses its own minimum edge." : " Double-Doubles and Triple-Doubles are left out."}</p>
        </div>
      </div>

      {rail && (
        <SideRail open={wide} onClose={() => setSelKey(null)}>
          {details && <div className="mb-6">{details}</div>}
          <Slip />
        </SideRail>
      )}
      {!wide && sel && <Drawer onClose={() => setSelKey(null)}>{details}</Drawer>}
      {popup}
    </div>
  );
}

/** `label` is the section's name in words; `title` is how it's drawn, when that isn't just the words. */
interface Section { key: string; label: string | null; title?: React.ReactNode; plays: Play[] }
/** A section's heading when the list is grouped by game, book or start time. Any of its plays will do. */
function sectionTitle(pl: Play, by: Exclude<PlaysGroupBy, "market">, slate: SlateBase): Pick<Section, "label" | "title"> {
  const g = pl.e.game, when = `${fmtDay(g.start)} ${fmtTime(g.start)}`;
  if (by === "time") return { label: when, title: <span className="max-sm:text-[14px]">{when}</span> };
  if (by === "book") return { label: BOOK_BY_KEY[pl.books[0].book]?.name ?? pl.books[0].book, title: <BookBadge book={pl.books[0].book} size="md" className="text-[15px]! font-semibold!" /> };
  const away = slate.teams[g.awayId], home = slate.teams[g.homeId];
  return {
    label: `${away?.abbr ?? "?"} @ ${home?.abbr ?? "?"}`,
    title: <><GameMark away={away} home={home} size={22} /><span className="ml-2.5 hidden @[640px]:inline">{away?.abbr} @ {home?.abbr}</span><span className="ml-2 text-[13px] font-normal text-muted @[640px]:hidden">{fmtTime(g.start)}</span><span className="ml-2.5 hidden text-[13px] font-normal text-muted @[640px]:inline">{when}</span></>,
  };
}

interface RowProps { fmt: OddsFormat; showFair: boolean; booksOf: (pl: Play) => BookLine[]; rungsOf: (pl: Play) => Rung[]; stakeOf: (pl: Play) => Stake; toOpp: (pl: Play) => EdgeOpp; selected: string | null; onSelect: (pl: Play) => void; onPlayer: (pl: Play) => void }

/** Photo, bet, edge, best price, stake, buttons. Phones stack these on two lines instead. Columns after the bet are centered and evenly spaced, same as Player Cards. */
const COLS = "@[640px]:grid-cols-[56px_minmax(0,1fr)_72px_222px_44px_98px] @[760px]:grid-cols-[56px_minmax(0,1fr)_92px_222px_64px_108px] @[900px]:grid-cols-[56px_minmax(0,1fr)_120px_222px_84px_118px] @[1080px]:grid-cols-[56px_minmax(0,1fr)_160px_262px_124px_138px]";

/** Main plays and alt lines each get one card: totals on top, then a row per market (or game, book or time). */
const CARD = "mt-3 rounded-xl border border-line-2 bg-panel px-3 sm:px-4";
const HEAD = "min-h-12 sm:flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-1 py-2";

/** One section's plays: a row with its count and stake, which opens the list under it. */
function PlaySection({ s, open, onToggle, noun = "play", ...row }: { s: Section; noun?: string; open: boolean; onToggle: () => void } & RowProps) {
  const id = useId();
  return (
    <section className="border-t border-line" aria-label={s.label ?? "Plays"}>
      {s.label && (
        <h3>
          <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} title={open ? `Collapse ${s.label}` : `Show ${s.label}`}
            className="group -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center rounded-lg px-2 text-left text-[13px] tabular-nums text-muted hover:bg-panel-2">
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-strong">{s.title ?? s.label}</span>
            <span className="w-20 text-right max-[429px]:w-16">{plural(s.plays.length, noun)}</span>
            <span className="w-20 text-right font-semibold text-fg max-[429px]:w-16">{money(s.plays.reduce((t, pl) => t + row.stakeOf(pl).amt, 0))}</span>
            <IChevronDown className={cx("ml-3 h-4 w-4 shrink-0 text-muted transition-transform group-hover:text-fg", !open && "-rotate-90")} />
          </button>
        </h3>
      )}
      <div id={id} hidden={!open}>{open && (<>
      <div aria-hidden className={cx("-mx-3 hidden gap-x-3.5 @[640px]:gap-x-2.5 @[760px]:gap-x-3.5 px-3 pb-1.5 pt-1 text-[11px] font-medium leading-none text-dim @[640px]:grid", COLS)}>
        <span className="col-span-2">Bet</span><span className="text-center">{row.showFair ? "Fair Odds" : "Edge"}</span><span className="text-center">Best Price</span><span className="text-center">Stake</span>
      </div>
      <ul>{s.plays.map((pl) => <PlayRow key={playKey(pl)} pl={pl} {...row} />)}</ul>
      </>)}</div>
    </section>
  );
}

/**
 * The bet, always on one line: ladder + the alt line, then house + the main line (each icon sits before its own number).
 * When the row is narrow it uses the short market name, and if that still doesn't fit the text shrinks instead of wrapping.
 */
function BetLine({ pl, alt }: { pl: Play; alt: boolean }) {
  const main = alt && pl.main != null ? String(pl.main) : null;
  const tight = betText(pl, "tight");
  const used = (alt ? 20 : 0) + (main ? 22 + main.length * 7.5 : 0); // icons, gaps and the main number, in px
  return (
    <div className="@container">
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <span className="inline-flex min-w-0 items-center gap-1">
          {alt && <span title="Alt line" className="shrink-0 text-muted"><IAltLadder /><span className="sr-only">Alt line</span></span>}
          <button aria-label={betText(pl)} title={betText(pl)} style={{ fontSize: `min(16px, calc((100cqw - ${used}px) / ${(tight.length * 0.53).toFixed(2)}))` }}
            className="text-left font-semibold leading-[22px] tracking-[-0.01em] text-strong"><span className="@[250px]:hidden">{tight}</span><span className="hidden @[250px]:inline">{betText(pl, true)}</span></button>
        </span>
        {main && <span title={`Main line ${main}`} className="ml-1 inline-flex shrink-0 items-center gap-[3px] text-[13px] font-medium tabular-nums text-muted"><IMainHouse className="h-[9px] w-[9px]" /><span className="sr-only">Main line</span>{main}</span>}
      </div>
    </div>
  );
}

/** One play, player name on top. Phones: bet + price on one line, then edge + Pick. Wider: bet, edge, best price, stake and Pick in columns. Clicking the name opens his game log; the rest of the row shows the play's details. */
function PlayRow({ pl, fmt, showFair, booksOf, rungsOf, stakeOf, toOpp, selected, onSelect, onPlayer }: { pl: Play } & RowProps) {
  const { e } = pl;
  const [top, next] = pl.books;
  const [open, setOpen] = useState(false);
  const id = useId();
  const st = stakeOf(pl);
  const alt = e.prop.alt || (pl.line !== e.line && !pl.own);
  const books = alt ? [] : booksOf(pl);
  const fair = formatOdds(probToAmerican(pl.p), fmt);
  const allPrices = pl.books.map((b) => `${b.book} ${formatOdds(b.odds, fmt)}`).join(", ");
  const price = <b className="text-[17px] font-bold tabular-nums text-strong">{formatOdds(top.odds, fmt)}</b>;
  const toggle = (alt || books.length > 0) && <BookLinesToggle open={open} id={id} ladder={alt} label={`${e.player.name} ${e.market.label}`} onToggle={() => setOpen(!open)} />;
  return (
    <li onClick={() => onSelect(pl)}
      className={cx("-mx-3 grid cursor-pointer grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 border-t border-line px-3 py-3 @[760px]:gap-x-3.5", COLS,
        selected === playKey(pl) ? "rounded-xl bg-panel-2" : "hover:bg-panel-2/60")}>
      <div className="row-span-2 @[640px]:row-span-1"><PlayerPhoto e={e} /></div>
      <div className="col-span-2 min-w-0 @[640px]:col-span-1">
        <div className="flex items-center gap-x-[5px] whitespace-nowrap text-[13px] leading-snug text-muted @[640px]:flex-wrap">
          <button type="button" aria-haspopup="dialog" title={`${e.player.name} game log`} onClick={(ev) => { ev.stopPropagation(); onPlayer(pl); }} className="min-w-0 truncate text-left text-[16px] font-bold tracking-[-0.01em] text-strong hover:underline @[640px]:text-[15px]">{e.player.name}</button>
          <InjuryTag player={e.player} /> <PosMatchup e={e} /><LowMinutesTag e={e} />
        </div>
        <div className="mt-[3px] flex items-center gap-2">
          <div className="min-w-0 flex-1"><BetLine pl={pl} alt={alt} /></div>
          {/* phones: the best price sits beside the bet, logo only; the arrow opens every other price */}
          <div className="flex shrink-0 flex-col @[640px]:hidden" title={allPrices}>
            <div className="flex items-center gap-1.5">{price}<BookBadge book={top.book} size="sm" iconOnly /><span className="sr-only">{top.book}</span>{toggle}</div>
            <Liquidity money={top.money} word className="text-right leading-tight" />
          </div>
        </div>
        <Unverified e={e} line={pl.line} className="block text-[12px]" />
        {e.game.sport === "NFL" && <ModelChips name={e.player.name} team={e.team.abbr} pos={e.player.pos} opp={e.opp.abbr} className="mt-0.5" />}
      </div>
      <div className={cx("flex items-baseline gap-[7px] text-[20px] font-bold leading-[22px] tabular-nums tracking-[-0.02em] @[640px]:block @[640px]:text-center", showFair ? "text-strong" : edgeCls(pl.edge))} title={showFair ? `${formatPct(pl.edge)} edge` : `Fair ${fair}`}>
        {showFair ? fair : formatPct(pl.edge, 1)}
        {e.projection != null && !e.market.binary && <div title="Your projection" className="whitespace-nowrap text-[12px] font-medium leading-snug tracking-normal text-muted">Proj {e.projection.toFixed(2)}</div>}
      </div>
      <div className="hidden min-w-0 @[640px]:block" title={allPrices}>
        <div className={PRICE_GRID}>
          <span className="text-right">{price}</span>
          <BookChip book={top.book} money={top.money} open={open} id={id} ladder={alt} label={`${e.player.name} ${e.market.label}`} onToggle={alt || books.length > 0 ? () => setOpen(!open) : undefined} />
        </div>
        {next && <div className={cx(PRICE_GRID, "mt-1 text-[12px] text-dim")}><span title="Next best price" className="whitespace-nowrap text-right tabular-nums"><span className="sr-only">Next best </span>{formatOdds(next.odds, fmt)}</span><span className="flex min-w-0 items-center gap-1.5 pl-[7px] pr-[23px]"><BookBadge book={next.book} size="xs" className="text-[12px]!" /><Liquidity money={next.money} className="ml-auto text-[12px]!" /></span></div>}
      </div>
      <div className="hidden text-center text-[14px] font-semibold tabular-nums text-muted @[640px]:block" title={stakeTip(st)}>{money(st.amt)}{st.max && <MaxTag />}</div>
      <div className="flex items-center justify-end gap-1.5" onClick={(ev) => ev.stopPropagation()}>
        <PickButton o={toOpp(pl)} compact /><PlacedToggle k={placedKey(e.prop.id, pl.side, pl.line)} />
      </div>
      {open && alt && <AltLadder id={id} rungs={rungsOf(pl)} side={pl.side} line={pl.line} main={pl.main} fmt={fmt} showFair={showFair} toOpp={toOpp} />}
      {open && !alt && books.length > 0 && <BookLines id={id} e={e} side={pl.side} lines={books} fmt={fmt} showFair={showFair} />}
    </li>
  );
}

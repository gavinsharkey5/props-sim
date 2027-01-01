"use client";
import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import type { EdgeOpp } from "@/lib/edges";
import { PickButton, Slip } from "./edges/common";
import DataStatus from "./DataStatus";
import FitRow from "./FitRow";
import GameStrip from "./GameStrip";
import { UploadBarButton } from "./LoadProjections";
import { countBetFilters, passesBet, NO_BET } from "@/lib/betFilters";
import { hitLabel, recentHit } from "@/lib/recent";
import AllLines from "./plays/AllLines";
import PlayDetails from "./plays/PlayDetails";
import { EmptyNote, BooksButton, Drawer, FairOddsCheck, FiltersButton, MinEdgeBox, PickRow, FilterRow, SortRow, BetFilterRows, FiltersHead, OddsRangeRow, ClearFilters, ToolbarTop, PlayerPhoto, PosMatchup, SideRail, TAB_BAR, tabCls, useRail } from "./plays/common";
import type { CardsChrome } from "./PlayerCards";
import type { AltStep, LadderRow, MarketRow } from "./PlayerView";
import InjuryTag from "./InjuryTag";
import { LowMinutesLine, LowMinutesTag } from "./LowMinutes";
import Unverified from "./Unverified";
import { unverified } from "@/lib/verified";
import { BookBadge, Liquidity, cx, fmtLine } from "./ui";
import { IChevronDown, ICollapseAll, IExpandAll, IFlask, IReceipt, IStar } from "./icons";
import { hasStarList } from "@/lib/stars";
import { canPaper, ladderId } from "@/lib/paper/ladders";
import { STAKE } from "@/lib/paper/types";
import { usePaperLadders } from "@/store/paperLadders";

/** A player's market with two or more overs above the main line at the rung floor. */
export interface Ladder { r: MarketRow; rungs: AltStep[]; score: number }

const SORTS = [["rungs", "Most Rungs"], ["edge", "Best Edge"], ["time", "Game Time"], ["player", "Player"], ["market", "Market"]] as const;
type SortKey = (typeof SORTS)[number][0];
const SHOWN = 5; // rungs listed per ladder; the rest open with "more rungs"
const ladderKey = (l: Ladder) => `${l.r.e.player.id}|${l.r.e.market.key}`;
const bestOf = (l: Ladder) => l.rungs.reduce((a, b) => (b.edge > a.edge ? b : a));

/** Ladders in list order, with each player's markets together at the spot of their first one. */
export function byPlayer(list: Ladder[]): Ladder[][] {
  const m = new Map<string, Ladder[]>();
  for (const l of list) m.set(l.r.e.player.id, [...(m.get(l.r.e.player.id) ?? []), l]);
  return [...m.values()];
}

/** Ladders: overs above the main line where several rungs still carry an edge. */
export default function Ladders({ ladders: given, fmt, altOpp, ladderFor, starIds, simulate, priced, slate, notice, search, tools, filters, phoneMarket, filterCount }: CardsChrome & {
  ladders: Ladder[]; fmt: OddsFormat; altOpp: (a: AltStep) => EdgeOpp; ladderFor: (playerId: string, marketKey: string) => LadderRow[]; starIds: Set<string>; simulate: (r: MarketRow) => string | null | undefined;
}) {
  const sport = useApp((s) => s.sport);
  const setGrid = useApp((s) => s.setGrid);
  const min = useApp((s) => s.grid.pvLadderMin ?? 15);
  const starsOnly = useApp((s) => s.grid.pvLadStarsOnly ?? true);
  const minOdds = useApp((s) => s.grid.pvMinOdds ?? null);
  const maxOdds = useApp((s) => s.grid.pvMaxOdds ?? null);
  const showFair = useApp((s) => !!s.grid.pvShowFair);

  const bet = useApp((s) => s.grid.pvBet) ?? NO_BET;
  const nBet = countBetFilters(bet, sport, true);
  // a ladder needs two rungs, so one with a single rung left after the filters is dropped
  const ladders = useMemo(() => (nBet ? given.map((l) => ({ ...l, rungs: l.rungs.filter((x) => passesBet(l.r.e, "over", x.line, { ...bet, side: undefined })) })).filter((l) => l.rungs.length > 1) : given), [given, bet, nBet]);
  const isStar = (l: Ladder) => starIds.has(l.r.e.player.id);
  const starred = ladders.filter(isStar);
  const [sortBy, setSortBy] = useState<SortKey>("rungs");
  const list = useMemo(() => {
    const val = (l: Ladder) => (sortBy === "edge" ? -bestOf(l).edge : sortBy === "time" ? l.r.e.game.start : sortBy === "player" ? l.r.e.player.name : l.r.e.market.label);
    return [...(starsOnly ? starred : ladders)].sort((a, b) => {
      if (sortBy === "rungs") return Number(isStar(b)) - Number(isStar(a)) || b.rungs.length - a.rungs.length || b.score - a.score; // your stars first
      const x = val(a), y = val(b);
      return x < y ? -1 : x > y ? 1 : b.score - a.score;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ladders, starIds, starsOnly, sortBy]);

  // sorted by market, each ladder stands alone so the markets stay together
  const alone = sortBy === "market";
  const groups = alone ? list.map((l) => [l]) : byPlayer(list);
  // players start open; the closed ones are remembered until their next game
  const closed = useApp((s) => s.grid.ladClosed) ?? [];
  const foldKey = (g: Ladder[]) => `${g[0].r.e.player.id}|${g[0].r.e.game.id}${alone ? `|${g[0].r.e.market.key}` : ""}`;
  const setClosed = (keys: string[]) => setGrid({ ladClosed: keys.slice(-500) });
  const foldKeys = groups.map(foldKey);
  const anyOpen = foldKeys.some((k) => !closed.includes(k));
  const toggleAll = () => setClosed(anyOpen ? [...new Set([...closed, ...foldKeys])] : closed.filter((k) => !foldKeys.includes(k)));

  const loadPaper = usePaperLadders((s) => s.load);
  useEffect(() => { void loadPaper(); }, [loadPaper]);
  const [picking, setPicking] = useState<string | null>(null); // the ladder whose rungs are being picked for Paper Trades

  const sorts = priced ? SORTS : SORTS.filter(([k]) => k !== "edge");
  const { rail, wide } = useRail();
  const [selKey, setSelKey] = useState<{ key: string; line?: number } | null>(null);
  const sel = list.find((l) => ladderKey(l) === selKey?.key) ?? (wide ? list[0] : undefined);
  const rung = sel && (sel.rungs.find((x) => x.line === selKey?.line && ladderKey(sel) === selKey?.key) ?? bestOf(sel));
  const sim = sel && priced && simulate(sel.r);
  const details = sel && rung && (
    <PlayDetails short key={ladderKey(sel)} fmt={fmt} firstTab="lines" action={<PickButton o={altOpp(rung)} />}
      pl={{ e: rung.e, side: rung.side, line: rung.line, edge: rung.edge, p: rung.p, books: [{ book: rung.book, odds: rung.odds, edge: rung.edge }] }}
      lines={<AllLines rows={ladderFor(sel.r.e.player.id, sel.r.e.market.key).filter((l) => l.line >= sel.r.e.line)} main={sel.r.e.line} side0="over" fmt={fmt} showFair={showFair} altOpp={altOpp} />}
      link={sim ? <Link href={sim} className="flex items-center gap-1.5 hover:text-fg hover:underline"><IFlask className="h-3.5 w-3.5" />Simulate</Link> : undefined} />
  );

  const resetFilters = () => setGrid({ pvMinOdds: null, pvMaxOdds: null, phase: "pregame", pvBet: {} });
  const nFilters = filterCount + nBet + (minOdds != null || maxOdds != null ? 1 : 0);
  const TABS: [boolean, string, number, string][] = [
    [true, "Stars", starred.length, `${hasStarList(sport) ? `Your ${sport} star list` : "Top 20% at each position by projection"}, plus players you star on Player Cards`],
    [false, "All Players", ladders.length, "Every ladder on the slate, stars first"],
  ];

  const foldAll = (
    <button type="button" onClick={toggleAll} aria-label={anyOpen ? "Collapse All" : "Expand All"} title={anyOpen ? "Collapse All" : "Expand All"}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-panel hover:text-fg">
      {anyOpen ? <ICollapseAll /> : <IExpandAll />}
    </button>
  );

  return (
    <div className="flex items-start gap-5">
      <div className={cx("@container mx-auto -mt-1 min-w-0 flex-1", !rail && "max-w-[1180px]")}>
        <h1 className="sr-only">{sport} Ladders</h1>
        <GameStrip slate={slate} bare toRail={rail} phoneStatus />
        {notice && <div className="mt-4">{notice}</div>}
        <LowMinutesLine slate={slate} listed={list.map((l) => l.r.e)} />

        <FitRow className={"mt-3 items-center justify-between gap-3 sm:mt-5"}>
          <div role="tablist" aria-label="Players shown" className={cx("flex w-fit sm:max-w-full", TAB_BAR)}>
            {TABS.map(([k, l, n, t]) => (
              <button key={l} role="tab" aria-selected={starsOnly === k} title={t} onClick={() => setGrid({ pvLadStarsOnly: k })}
                className={tabCls(starsOnly === k)}>
                {k && <IStar className="-mt-0.5 mr-1.5 inline h-3.5 w-3.5 text-warn" filled />}{l} <span className={cx("ml-0.5 font-normal tabular-nums", starsOnly === k ? "text-muted" : "text-dim")}>{n}</span>
              </button>
            ))}
          </div>
          <div className={"flex shrink-0 items-center gap-1"}>
            <div className="max-sm:hidden"><DataStatus sport={sport} /></div>
            {list.length > 0 && foldAll}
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
          {priced && <MinEdgeBox value={min} step={2.5} info="Hides rungs with less edge than this. Rungs also need an 8% chance to hit." onChange={(v) => setGrid({ pvLadderMin: v })} />}
          <FiltersButton className="max-sm:hidden" wide count={nFilters}>
            <FiltersHead count={nFilters} onReset={resetFilters} />
            <SortRow value={sortBy} options={sorts} onChange={setSortBy} />
            <BetFilterRows ladders sport={sport} value={bet} onChange={(v) => setGrid({ pvBet: v })} />
            <OddsRangeRow min={minOdds} max={maxOdds} onChange={(a, b) => setGrid({ pvMinOdds: a, pvMaxOdds: b })} />
            {filters}
          </FiltersButton>
          {priced && <FairOddsCheck on={showFair} onChange={(v) => setGrid({ pvShowFair: v })} />}
          <ClearFilters count={nFilters} onClear={resetFilters} />
          <UploadBarButton className="max-sm:hidden" short={priced ? "@max-[979px]:hidden" : "@max-[803px]:hidden"} />
          </FilterRow>
        </div>

        <div className="mt-4">
          {list.length ? (
            <div className={alone ? CARDS : undefined}>
              {groups.map((g) => (
                <PlayerLadders key={ladderKey(g[0])} alone={alone} open={!closed.includes(foldKey(g))} onToggle={() => setClosed(closed.includes(foldKey(g)) ? closed.filter((k) => k !== foldKey(g)) : [...closed, foldKey(g)])} group={g} star={isStar(g[0])} fmt={fmt} showFair={showFair} altOpp={altOpp} paper={priced} picking={picking} onPicking={setPicking}
                  selected={sel ? { key: ladderKey(sel), line: rung!.line } : null} onSelect={(l, line) => setSelKey({ key: ladderKey(l), line })} />
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-panel px-6 py-10 text-center text-sm text-muted">
              <EmptyNote>{starsOnly && ladders.length ? <>None of your stars have a ladder right now. <button onClick={() => setGrid({ pvLadStarsOnly: false })} className="font-semibold text-fg underline">Show all {ladders.length}</button></> : given.length && nBet ? <>No ladders match your filters. <button onClick={resetFilters} className="font-semibold text-fg underline">Reset Filters</button></> : priced ? `No ladders at ${min}%+ edge right now. Try a lower Min Edge.` : "No ladders right now: they need two alt lines he has hit in 3 of his last 10 games."}</EmptyNote>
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

/** Cards side by side: one on phones, two on laptops, three on wide screens. */
const CARDS = "grid grid-cols-1 items-start gap-3 @[720px]:grid-cols-2 @[1080px]:grid-cols-3";
/** Bet, hit, edge, price, Pick: the same columns in every card, so rungs line up down and across. */
const RUNG = "grid grid-cols-[52px_32px_64px_minmax(0,1fr)_62px] items-center gap-x-2 px-2 @[390px]:gap-x-3";

/** One player: name on top, then a card for each of their markets, as many across as fit. Clicking the heading collapses it. */
function PlayerLadders({ alone, open, onToggle, group, star, fmt, showFair, altOpp, paper, picking, onPicking, selected, onSelect }: { alone: boolean; open: boolean; onToggle: () => void; group: Ladder[]; star: boolean; paper: boolean; picking: string | null; onPicking: (key: string | null) => void; fmt: OddsFormat; showFair: boolean; altOpp: (a: AltStep) => EdgeOpp; selected: { key: string; line: number } | null; onSelect: (l: Ladder, line: number) => void }) {
  const { e } = group[0].r;
  const id = useId();
  const best = Math.max(...group.map((l) => bestOf(l).edge));
  return (
    <section aria-label={`${e.player.name} ladders`} className="border-t border-line py-4">
      <header onClick={(ev) => { if (!(ev.target as HTMLElement).closest("a, button")) onToggle(); }} className="group flex cursor-pointer items-center gap-3.5 pl-0.5">
        <PlayerPhoto e={e} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 text-[16px] font-semibold leading-snug tracking-[-0.01em] text-strong"><Link href={`/player/${e.player.id}?market=${e.market.key}&line=${e.line}`} className="truncate hover:underline">{e.player.name}</Link><InjuryTag player={e.player} />{star && <span className="text-[14px] text-warn" title="On your star list">★</span>}</h2>
          <FitRow className="mt-0.5 flex-wrap items-center gap-x-2 text-[12.5px] text-dim"><PosMatchup e={e} size={16} /><LowMinutesTag e={e} /><span className="max-sm:whitespace-nowrap">{group.length} {group.length === 1 ? "Ladder" : "Ladders"} · {group.map((l) => l.r.e.market.label).join(", ")}</span></FitRow>
        </div>
        {!open && paper && !showFair && <span className="hidden shrink-0 text-[13px] tabular-nums text-muted @[480px]:inline">Best Edge <b className="text-pos">{formatPct(best, 1)}</b></span>}
        <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} aria-label={`${open ? "Collapse" : "Show"} ${e.player.name} ladders`} title={open ? "Collapse" : "Show Ladders"} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted group-hover:text-fg hover:bg-panel">
          <IChevronDown className={cx("h-4 w-4 transition-transform", !open && "-rotate-90")} />
        </button>
      </header>
      {/* hidden, not removed, so opened rungs and checked boxes are still there when it reopens */}
      <div id={id} hidden={!open} className={cx("mt-3", !alone && CARDS)}>
        {group.map((l) => <LadderRungs key={ladderKey(l)} l={l} fmt={fmt} showFair={showFair} altOpp={altOpp} paper={paper} picking={picking === ladderKey(l)} onPicking={(on) => onPicking(on ? ladderKey(l) : null)} selected={selected?.key === ladderKey(l) ? selected.line : null} onSelect={(line) => onSelect(l, line)} />)}
      </div>
    </section>
  );
}

/** One market's card (book names show when it is wide enough, else just the logo): main line and projection, then each rung with its chance, edge, best price and Pick. "Paper Trade" swaps Pick for checkboxes. */
function LadderRungs({ l, fmt, showFair, altOpp, paper, picking, onPicking, selected, onSelect }: { l: Ladder; fmt: OddsFormat; showFair: boolean; paper: boolean; picking: boolean; onPicking: (on: boolean) => void; altOpp: (a: AltStep) => EdgeOpp; selected: number | null; onSelect: (line: number) => void }) {
  const { e } = l.r;
  const more = l.rungs.length - SHOWN;
  const [open, setOpen] = useState(false);
  const { bets, enabled, add, remove } = usePaperLadders();
  const sport = e.player.sport;
  const canAdd = paper && enabled && canPaper(sport, e.market.key) && new Date(e.game.start) > new Date();
  const choosing = picking && canAdd;
  const ids = new Set(bets?.map((b) => b.id));
  const idOf = (line: number) => ladderId(e.game.start, e.player.id, e.market.key, line);
  const onPaper = l.rungs.filter((x) => ids.has(idOf(x.line))).length;
  const [checked, setChecked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const free = l.rungs.filter((x) => !ids.has(idOf(x.line)));
  const chosen = free.filter((x) => checked.includes(x.line));
  const start = (on: boolean) => { setChecked([]); setError(null); onPicking(on); };
  const toggle = (line: number) => setChecked((c) => (c.includes(line) ? c.filter((x) => x !== line) : [...c, line]));
  const save = async (work: Promise<string | null>, close = false) => { setBusy(true); const err = await work; setBusy(false); setError(err); if (!err && close) start(false); };
  const addChosen = () => save(add({
    sport, playerId: e.player.id, gameId: e.game.id, market: e.market.key, main: e.line, mean: e.projection ?? undefined,
    rungs: chosen.map((x) => ({ line: x.line, book: x.book, odds: x.odds, prob: x.p, edge: x.edge })),
  }), true);
  const allUnverified = l.rungs.every((x) => unverified(x.e, x.line)); // one tag by the market instead of one per rung
  return (
    <div className="@container min-w-0 rounded-xl bg-panel p-2">
      <div className="flex min-h-10 items-start justify-between gap-2 px-2 pb-1.5 pt-1">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-snug text-fg">{e.market.label}</h3>
          <div className="text-[12.5px] leading-snug text-muted">main {fmtLine(e.line)}{e.projection != null && <> · proj {e.projection.toFixed(2)}</>}</div>
          {allUnverified && <Unverified e={l.rungs[0].e} line={l.rungs[0].line} className="text-[12px]" />}
        </div>
        {canAdd && !choosing && (
          <button onClick={() => start(true)} aria-label={`Paper trade ${e.player.name} ${e.market.label}`} title="Pick rungs to add to Paper Trades. Nothing is placed."
            className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-panel-2 px-2.5 text-[12.5px] font-semibold text-muted hover:text-fg">
            <IReceipt className="h-3.5 w-3.5" />Paper Trade{onPaper > 0 && <span className="text-pos">· {onPaper} added</span>}
          </button>
        )}
      </div>
      <div className="min-w-0">
        <ul>
          {(open || choosing ? l.rungs : l.rungs.slice(0, SHOWN)).map((x) => (
            <li key={x.line} onClick={() => (!choosing ? onSelect(x.line) : !busy && !ids.has(idOf(x.line)) && toggle(x.line))} className={cx(RUNG, "min-h-10 cursor-pointer rounded-lg tabular-nums", (choosing ? checked.includes(x.line) : selected === x.line) ? "bg-panel-2" : "hover:bg-panel-2/50")}>
              <button aria-label={`Over ${fmtLine(x.line)} ${e.market.label} details`} title={`Over ${fmtLine(x.line)} ${e.market.label}`} className="whitespace-nowrap text-left text-[15px] font-semibold text-strong">o{fmtLine(x.line)}</button>
              <span className="text-[13px] text-muted" title={x.est ? "The chance the price implies" : "Chance to hit"}>{(x.p * 100).toFixed(0)}%</span>
              <span className={cx("text-[15px] font-bold", x.est || showFair ? "text-strong" : "text-pos")}>{x.est ? hitLabel(recentHit(x.e, x.line, "over")) : showFair ? formatOdds(probToAmerican(x.p), fmt) : formatPct(x.edge, 1)}</span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                <b className="min-w-[42px] text-right text-[15px] font-bold leading-tight text-strong">{formatOdds(x.odds, fmt)}</b>
                <BookBadge book={x.book} size="sm" className="text-[12.5px]! text-fg [&>span:last-child]:hidden @[390px]:[&>span:last-child]:inline" />
                <Liquidity money={x.money} className="max-w-[62px] basis-full text-right leading-none @[460px]:ml-auto @[460px]:max-w-none @[460px]:basis-auto @[460px]:text-[12px]!" />
                {!allUnverified && <Unverified e={x.e} line={x.line} className="text-[11px] leading-none" />}
              </span>
              <span onClick={(ev) => ev.stopPropagation()} className="flex justify-end">
                {!choosing ? <PickButton o={altOpp(x)} compact /> : ids.has(idOf(x.line)) ? (
                  <button disabled={busy} onClick={() => save(remove(idOf(x.line)))} aria-label={`Remove over ${fmtLine(x.line)} from Paper Trades`} title="Already on Paper Trades. Click to take it off." className="h-7 whitespace-nowrap text-[12.5px] font-semibold text-pos hover:text-neg">Added ✕</button>
                ) : (
                  <label className="flex h-9 w-full cursor-pointer items-center justify-center"><input type="checkbox" disabled={busy} checked={checked.includes(x.line)} onChange={() => toggle(x.line)} aria-label={`Over ${fmtLine(x.line)} ${e.market.label}`} className="h-[18px] w-[18px] cursor-pointer accent-pos" /></label>
                )}
              </span>
            </li>
          ))}
        </ul>
        {more > 0 && !choosing && <button aria-expanded={open} onClick={() => setOpen(!open)} className="h-8 px-2 text-left text-[13px] font-medium text-muted hover:text-fg">{open ? "Show Fewer" : `${more} More ${more === 1 ? "Rung" : "Rungs"}`}</button>}
        {choosing && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 px-2 text-[13px]">
            <button disabled={!chosen.length || busy} onClick={addChosen} className="h-9 rounded-lg bg-pos px-3.5 font-semibold text-on-accent disabled:opacity-40">
              {busy ? "Saving…" : chosen.length ? `Add ${chosen.length} ${chosen.length === 1 ? "Rung" : "Rungs"} · $${chosen.length * STAKE[sport]}` : "Pick Rungs"}
            </button>
            {free.length > 1 && <button disabled={busy} onClick={() => setChecked(chosen.length === free.length ? [] : free.map((x) => x.line))} className="h-9 rounded-lg px-2.5 font-semibold text-muted hover:bg-panel-2 hover:text-fg">{chosen.length === free.length ? "Clear All" : "Select All"}</button>}
            <button disabled={busy} onClick={() => start(false)} className="h-9 rounded-lg px-2.5 font-semibold text-muted hover:bg-panel-2 hover:text-fg">{chosen.length ? "Cancel" : "Close"}</button>
            {error && <span role="alert" className="text-neg">{error}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

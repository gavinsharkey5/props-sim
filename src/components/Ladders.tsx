"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import type { EdgeOpp } from "@/lib/edges";
import { PickButton, Slip } from "./edges/common";
import DataStatus from "./DataStatus";
import GameStrip from "./GameStrip";
import { UploadHint } from "./LoadProjections";
import { hitLabel, recentHit } from "@/lib/recent";
import AllLines from "./plays/AllLines";
import PlayDetails from "./plays/PlayDetails";
import { BooksButton, Drawer, FairOddsCheck, FiltersButton, MinEdgeBox, SortRow, ToolbarTop, OptRow, PlayerPhoto, PosMatchup, SideRail, useRail, when } from "./plays/common";
import type { CardsChrome } from "./PlayerCards";
import type { AltStep, LadderRow, MarketRow } from "./PlayerView";
import InjuryTag from "./InjuryTag";
import Unverified from "./Unverified";
import { unverified } from "@/lib/verified";
import { BookBadge, cx, fmtLine } from "./ui";
import { SportTitleLogo } from "./shell/nav";
import { IFlask, IStar } from "./icons";
import { hasStarList } from "@/lib/stars";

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
export default function Ladders({ ladders, fmt, altOpp, ladderFor, starIds, simulate, priced, slate, notice, search, tools, filters, filterCount }: CardsChrome & {
  ladders: Ladder[]; fmt: OddsFormat; altOpp: (a: AltStep) => EdgeOpp; ladderFor: (playerId: string, marketKey: string) => LadderRow[]; starIds: Set<string>; simulate: (r: MarketRow) => string | null | undefined;
}) {
  const sport = useApp((s) => s.sport);
  const setGrid = useApp((s) => s.setGrid);
  const min = useApp((s) => s.grid.pvLadderMin ?? 15);
  const starsOnly = useApp((s) => s.grid.pvLadStarsOnly ?? true);
  const minOdds = useApp((s) => s.grid.pvMinOdds ?? null);
  const maxOdds = useApp((s) => s.grid.pvMaxOdds ?? null);
  const showFair = useApp((s) => !!s.grid.pvShowFair);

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

  const nFilters = filterCount + (minOdds != null || maxOdds != null ? 1 : 0);
  const TABS: [boolean, string, number, string][] = [
    [true, "Stars", starred.length, `${hasStarList(sport) ? `Your ${sport} star list` : "Top 20% at each position by projection"}, plus players you star on Player Cards`],
    [false, "All Players", ladders.length, "Every ladder on the slate, stars first"],
  ];

  return (
    <div className="flex items-start gap-5">
      <div className={cx("@container mx-auto min-w-0 flex-1 pt-2", !rail && "max-w-[1180px]")}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> {list.length} {list.length === 1 ? "Ladder" : "Ladders"}</h1>
          </div>
          <DataStatus sport={sport} />
        </div>

        <div className="mt-3 sm:mt-5"><GameStrip slate={slate} bare toRail={rail} /></div>
        {notice && <div className="mt-4">{notice}</div>}
        <UploadHint />

        <div className="mt-3 bar-cards flex flex-wrap items-center gap-2 sm:mt-5">
          <ToolbarTop tools={tools}>{search}</ToolbarTop>
          <label className="bar-sort hidden h-9 shrink-0 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted sm:flex">
            <span className="bar-x1">Sort</span>
            <select value={sortBy} onChange={(ev) => setSortBy(ev.target.value as SortKey)} className="min-w-0 bg-transparent font-semibold text-fg outline-none">
              {sorts.map(([k, l]) => <option key={k} value={k} className="bg-panel">{l}</option>)}
            </select>
          </label>
          <BooksButton />
          {priced && <MinEdgeBox value={min} step={2.5} info="Hides rungs with less edge than this. Rungs also need an 8% chance to hit." onChange={(v) => setGrid({ pvLadderMin: v })} />}
          <FiltersButton count={nFilters}>
            <SortRow value={sortBy} options={sorts} onChange={setSortBy} />
            {filters}
            <OptRow label="Shortest Odds" step={25} value={minOdds} info="Hides bigger favorites. At -200, a -250 bet is hidden." onChange={(v) => setGrid({ pvMinOdds: v })} />
            <OptRow label="Longest Odds" step={25} value={maxOdds} info="Hides bigger long shots. At +300, a +400 bet is hidden." onChange={(v) => setGrid({ pvMaxOdds: v })} />
          </FiltersButton>
          {priced && <FairOddsCheck on={showFair} onChange={(v) => setGrid({ pvShowFair: v })} />}
        </div>

        <div role="tablist" aria-label="Players shown" className="mt-4 flex gap-1">
          {TABS.map(([k, l, n, t]) => (
            <button key={l} role="tab" aria-selected={starsOnly === k} title={t} onClick={() => setGrid({ pvLadStarsOnly: k })}
              className={cx("h-9 whitespace-nowrap rounded-lg px-3 text-[14px] font-semibold", starsOnly === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>
              {k && <IStar className="-mt-0.5 mr-1.5 inline h-3.5 w-3.5 text-warn" filled />}{l} <span className={cx("ml-0.5 font-normal tabular-nums", starsOnly === k ? "text-muted" : "text-dim")}>{n}</span>
            </button>
          ))}
        </div>

        <div className="mt-4">
          {list.length ? (
            <>
              <LadderHead free={!priced} showFair={showFair} />
              {/* sorted by market, each ladder stands alone so the markets stay together */}
              {(sortBy === "market" ? list.map((l) => [l]) : byPlayer(list)).map((g) => (
                <PlayerLadders key={ladderKey(g[0])} group={g} star={isStar(g[0])} fmt={fmt} showFair={showFair} altOpp={altOpp}
                  selected={sel ? { key: ladderKey(sel), line: rung!.line } : null} onSelect={(l, line) => setSelKey({ key: ladderKey(l), line })} />
              ))}
            </>
          ) : (
            <div className="rounded-xl bg-panel px-6 py-10 text-center text-sm text-muted">
              {starsOnly && ladders.length ? <>None of your stars have a ladder right now. <button onClick={() => setGrid({ pvLadStarsOnly: false })} className="font-semibold text-fg underline">Show all {ladders.length}</button></> : priced ? `No ladders at ${min}%+ edge right now. Try a lower Min Edge.` : "No ladders right now: they need two alt lines he has hit in 3 of his last 10 games."}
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

/** Column widths shared by the headings and the rows. Narrow: player, then market, then rungs, stacked. */
const PLAYER = "@[700px]:grid @[700px]:grid-cols-[220px_minmax(0,1fr)] @[700px]:gap-x-5";
const MARKET = "@[960px]:grid @[960px]:grid-cols-[180px_minmax(0,1fr)] @[960px]:gap-x-5";
const RUNG = "grid grid-cols-[52px_34px_58px_minmax(0,1fr)_62px] items-center gap-x-2.5 px-2 @[700px]:gap-x-5";

function LadderHead({ showFair, free }: { showFair: boolean; free: boolean }) {
  return (
    <div className={cx("hidden pb-2 text-[12.5px] text-dim", PLAYER)}>
      <span>Player</span>
      <div className={MARKET}>
        <span className="hidden @[960px]:block">Market</span>
        <div className={RUNG}><span>Bet</span><span className="text-right" title={free ? "The chance the price implies" : undefined}>{free ? "Imp." : "Hit"}</span><span className="text-right">{free ? "Last 10" : showFair ? "Fair" : "Edge"}</span><span>Best Price</span><span /></div>
      </div>
    </div>
  );
}

/** One player: name on the left, then each of their markets with its rungs in columns that line up down the page. */
function PlayerLadders({ group, star, fmt, showFair, altOpp, selected, onSelect }: { group: Ladder[]; star: boolean; fmt: OddsFormat; showFair: boolean; altOpp: (a: AltStep) => EdgeOpp; selected: { key: string; line: number } | null; onSelect: (l: Ladder, line: number) => void }) {
  const { e } = group[0].r;
  return (
    <section aria-label={`${e.player.name} ladders`} className={cx("border-t border-line py-3.5", PLAYER)}>
      <header className="flex items-center gap-3.5 self-start pl-0.5 pt-0.5">
        <PlayerPhoto e={e} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 text-[16px] font-semibold leading-snug tracking-[-0.01em] text-strong"><Link href={`/player/${e.player.id}?market=${e.market.key}&line=${e.line}`} className="truncate hover:underline">{e.player.name}</Link><InjuryTag player={e.player} />{star && <span className="text-[14px] text-warn" title="On your star list">★</span>}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-dim"><PosMatchup e={e} size={16} /><span className="whitespace-nowrap">{when(e.game.start)}</span></div>
        </div>
      </header>
      <div className="mt-3 min-w-0 space-y-4 @[700px]:mt-0">
        {group.map((l) => <LadderRungs key={ladderKey(l)} l={l} fmt={fmt} showFair={showFair} altOpp={altOpp} selected={selected?.key === ladderKey(l) ? selected.line : null} onSelect={(line) => onSelect(l, line)} />)}
      </div>
    </section>
  );
}

/** One market's ladder: main line and projection, then each rung with its chance, edge, best price and Pick. */
function LadderRungs({ l, fmt, showFair, altOpp, selected, onSelect }: { l: Ladder; fmt: OddsFormat; showFair: boolean; altOpp: (a: AltStep) => EdgeOpp; selected: number | null; onSelect: (line: number) => void }) {
  const { e } = l.r;
  const more = l.rungs.length - SHOWN;
  const [open, setOpen] = useState(false);
  const allUnverified = l.rungs.every((x) => unverified(x.e, x.line)); // one tag by the market instead of one per rung
  return (
    <div className={MARKET}>
      <div className="flex flex-wrap items-baseline gap-x-2 px-2 pb-1 pt-1 @[960px]:block @[960px]:px-0">
        <h3 className="text-[14px] font-semibold leading-snug text-fg">{e.market.label}</h3>
        <div className="text-[12.5px] leading-snug text-muted">main {fmtLine(e.line)}{e.projection != null && ` · proj ${e.projection.toFixed(1)}`}</div>
        {allUnverified && <Unverified e={l.rungs[0].e} line={l.rungs[0].line} className="text-[12px]" />}
      </div>
      <div className="min-w-0">
        <ul>
          {(open ? l.rungs : l.rungs.slice(0, SHOWN)).map((x) => (
            <li key={x.line} onClick={() => onSelect(x.line)} className={cx(RUNG, "h-9 cursor-pointer rounded-lg tabular-nums", selected === x.line ? "bg-panel-2" : "hover:bg-panel-2/50")}>
              <button aria-label={`Over ${fmtLine(x.line)} ${e.market.label} details`} title={`Over ${fmtLine(x.line)} ${e.market.label}`} className="whitespace-nowrap text-left text-[15px] font-semibold text-strong">o{fmtLine(x.line)}</button>
              <span className="text-right text-[13px] text-muted" title={x.est ? "The chance the price implies" : "Chance to hit"}>{(x.p * 100).toFixed(0)}%</span>
              <span className={cx("text-right text-[15px] font-bold", x.est || showFair ? "text-strong" : "text-pos")}>{x.est ? hitLabel(recentHit(x.e, x.line, "over")) : showFair ? formatOdds(probToAmerican(x.p), fmt) : formatPct(x.edge, 1)}</span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                <b className="min-w-[46px] text-[15px] font-bold leading-tight text-strong">{formatOdds(x.odds, fmt)}</b>
                <BookBadge book={x.book} size="sm" className="text-[12.5px]! text-fg [&>span:last-child]:hidden @[480px]:[&>span:last-child]:inline" />
                {!allUnverified && <Unverified e={x.e} line={x.line} className="text-[11px] leading-none @[480px]:ml-1 @[480px]:text-[11.5px]" />}
              </span>
              <span onClick={(ev) => ev.stopPropagation()}><PickButton o={altOpp(x)} compact /></span>
            </li>
          ))}
        </ul>
        {more > 0 && <button aria-expanded={open} onClick={() => setOpen(!open)} className="h-8 px-2 text-left text-[13px] font-medium text-muted hover:text-fg">{open ? "Show Fewer" : `${more} More ${more === 1 ? "Rung" : "Rungs"}`}</button>}
      </div>
    </div>
  );
}

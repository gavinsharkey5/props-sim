"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import type { EdgeOpp } from "@/lib/edges";
import { PickButton, Slip } from "./edges/common";
import DataStatus from "./DataStatus";
import GameStrip from "./GameStrip";
import LoadProjections from "./LoadProjections";
import AllLines from "./plays/AllLines";
import PlayDetails from "./plays/PlayDetails";
import { BooksFilter, CheckRow, Drawer, FiltersButton, NumberRow, SortRow, OptRow, PlayerPhoto, SideRail, useRail, when } from "./plays/common";
import type { CardsChrome } from "./PlayerCards";
import type { AltStep, LadderRow, MarketRow } from "./PlayerView";
import InjuryTag from "./InjuryTag";
import Unverified from "./Unverified";
import { BookBadge, cx, fmtLine } from "./ui";
import { SportTitleLogo } from "./shell/nav";
import { IFlask, IStar } from "./icons";

/** A player's market with two or more overs above the main line at the rung floor. */
export interface Ladder { r: MarketRow; rungs: AltStep[]; score: number }

const SORTS = [["rungs", "Most rungs"], ["edge", "Best edge"], ["time", "Game time"], ["player", "Player"], ["market", "Market"]] as const;
type SortKey = (typeof SORTS)[number][0];
const NONE: string[] = [];
const SHOWN = 5; // rungs listed on a card; the rest open with "more rungs"
const ladderKey = (l: Ladder) => `${l.r.e.player.id}|${l.r.e.market.key}`;
const bestOf = (l: Ladder) => l.rungs.reduce((a, b) => (b.edge > a.edge ? b : a));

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
  const hidden = useApp((s) => s.grid.pvHiddenBooksBy?.[s.sport] ?? s.grid.pvHiddenBooks) ?? NONE;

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

  const { rail, wide } = useRail();
  const [selKey, setSelKey] = useState<{ key: string; line?: number } | null>(null);
  const sel = list.find((l) => ladderKey(l) === selKey?.key) ?? (wide ? list[0] : undefined);
  const rung = sel && (sel.rungs.find((x) => x.line === selKey?.line && ladderKey(sel) === selKey?.key) ?? bestOf(sel));
  const sim = sel && simulate(sel.r);
  const details = sel && rung && (
    <PlayDetails key={ladderKey(sel)} fmt={fmt} firstTab="lines" action={<PickButton o={altOpp(rung)} />}
      pl={{ e: rung.e, side: rung.side, line: rung.line, edge: rung.edge, p: rung.p, books: [{ book: rung.book, odds: rung.odds, edge: rung.edge }] }}
      lines={<AllLines rows={ladderFor(sel.r.e.player.id, sel.r.e.market.key).filter((l) => l.line >= sel.r.e.line)} main={sel.r.e.line} side0="over" fmt={fmt} showFair={showFair} altOpp={altOpp} />}
      link={sim ? <Link href={sim} className="flex items-center gap-1.5 hover:text-fg hover:underline"><IFlask className="h-3.5 w-3.5" />Simulate</Link> : undefined} />
  );

  const nFilters = filterCount + (minOdds != null || maxOdds != null ? 1 : 0) + (hidden.length ? 1 : 0);
  const TABS: [boolean, string, number, string][] = [
    [true, "Stars", starred.length, `${sport === "NFL" ? "Your NFL star list" : "Top 20% at each position by projection"}, plus players you star on Player Cards`],
    [false, "All players", ladders.length, "Every ladder on the slate, stars first"],
  ];

  return (
    <div className="flex items-start gap-8">
      <div className={cx("@container mx-auto min-w-0 flex-1 pt-2", rail && !wide ? "max-w-[1400px]" : "max-w-[1180px]")}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> {list.length} {list.length === 1 ? "Ladder" : "Ladders"}</h1>
            <p className="mt-1 text-[14px] text-muted">2+ alt overs at {min}%+ edge</p>
          </div>
          <DataStatus sport={sport} />
        </div>

        <div className="mt-3 sm:mt-5"><GameStrip slate={slate} bare /></div>
        {notice && <div className="mt-4">{notice}</div>}

        <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-5 @[680px]:flex-nowrap">
          {search}
          <label className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted sm:flex">
            Sort
            <select value={sortBy} onChange={(ev) => setSortBy(ev.target.value as SortKey)} className="bg-transparent font-semibold text-fg outline-none">
              {SORTS.map(([k, l]) => <option key={k} value={k} className="bg-panel">{l}</option>)}
            </select>
          </label>
          <FiltersButton count={nFilters}>
            <SortRow value={sortBy} options={SORTS} onChange={setSortBy} />
            {filters}
            <NumberRow label="Minimum rung edge" unit="%" step={2.5} value={min} title="Rungs also need at least an 8% chance to hit" onChange={(v) => setGrid({ pvLadderMin: Math.max(0, v) })} />
            <OptRow label="Shortest odds" step={25} value={minOdds} title="Leave out prices below this" onChange={(v) => setGrid({ pvMinOdds: v })} />
            <OptRow label="Longest odds" step={25} value={maxOdds} title="Leave out prices above this" onChange={(v) => setGrid({ pvMaxOdds: v })} />
            <CheckRow label="Show fair odds instead of edge" on={showFair} onChange={(v) => setGrid({ pvShowFair: v })} />
            <BooksFilter />
          </FiltersButton>
          <div className="ml-auto flex items-center gap-2">{tools}</div>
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
          {!priced ? <LoadProjections /> : list.length ? (
            <div className="grid items-start gap-3 @[760px]:grid-cols-2">
              {list.map((l) => <LadderCard key={ladderKey(l)} l={l} star={isStar(l)} fmt={fmt} showFair={showFair} altOpp={altOpp}
                selected={sel && ladderKey(sel) === ladderKey(l) ? rung!.line : null} onSelect={(line) => setSelKey({ key: ladderKey(l), line })} />)}
            </div>
          ) : (
            <div className="rounded-xl bg-panel px-6 py-10 text-center text-sm text-muted">
              {starsOnly && ladders.length ? <>None of your stars have a ladder right now. <button onClick={() => setGrid({ pvLadStarsOnly: false })} className="font-semibold text-fg underline">Show all {ladders.length}</button></> : `No ladders at ${min}%+ edge right now. Try a lower rung edge under Filters.`}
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

/** One ladder: the player, then each rung with its chance, best price, edge and Pick. */
function LadderCard({ l, star, fmt, showFair, altOpp, selected, onSelect }: { l: Ladder; star: boolean; fmt: OddsFormat; showFair: boolean; altOpp: (a: AltStep) => EdgeOpp; selected: number | null; onSelect: (line: number) => void }) {
  const { e } = l.r;
  const more = l.rungs.length - SHOWN;
  const [open, setOpen] = useState(false);
  return (
    <section aria-label={`${e.player.name} ${e.market.label}`} className={cx("@container rounded-xl bg-panel px-4 pb-1.5 pt-3.5", selected != null && "outline outline-1 outline-line-2")}>
      <header className="flex items-center gap-3 pb-3">
        <PlayerPhoto e={e} />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 text-[17px] font-bold leading-snug tracking-[-0.015em] text-strong"><Link href={`/player/${e.player.id}?market=${e.market.key}&line=${e.line}`} className="truncate hover:underline">{e.player.name}</Link><InjuryTag player={e.player} />{star && <span className="text-[14px] text-warn" title="On your star list">★</span>}</h2>
          <div className="truncate text-[13px] leading-snug text-fg">{e.market.label} <span className="text-muted">· main {fmtLine(e.line)}{e.projection != null && ` · proj ${e.projection.toFixed(1)}`}</span></div>
          <div className="truncate text-[12.5px] leading-snug text-dim">{e.player.pos ? `${e.player.pos} ` : ""}{e.team.abbr} {e.game.homeId === e.team.id ? "vs" : "at"} {e.opp.abbr} · {when(e.game.start)}</div>
        </div>
      </header>
      <ul>
        {(open ? l.rungs : l.rungs.slice(0, SHOWN)).map((x) => (
          <li key={x.line} onClick={() => onSelect(x.line)} className={cx("-mx-2 grid cursor-pointer grid-cols-[80px_30px_minmax(0,1fr)_56px_62px] items-center gap-x-2 @[430px]:grid-cols-[90px_34px_minmax(0,1fr)_60px_62px] border-t border-line px-2 py-1.5 tabular-nums", selected === x.line ? "rounded-lg bg-panel-2" : "hover:bg-panel-2/50")}>
            <button aria-label={`Over ${fmtLine(x.line)} ${e.market.label} details`} className="whitespace-nowrap text-left text-[14px] font-semibold text-strong @[430px]:text-[15px]">Over {fmtLine(x.line)}<Unverified e={x.e} line={x.line} className="block text-[11px] leading-none" /></button>
            <span className="text-right text-[13px] text-muted" title="Chance to hit">{(x.p * 100).toFixed(0)}%</span>
            <span className="flex min-w-0 items-center gap-1.5 @[430px]:pl-2"><b className="text-[15px] font-bold text-strong">{formatOdds(x.odds, fmt)}</b><BookBadge book={x.book} size="sm" className="text-[12.5px]! text-fg [&>span:last-child]:hidden @[430px]:[&>span:last-child]:inline" /></span>
            <span className={cx("text-right text-[15px] font-bold", showFair ? "text-strong" : "text-pos")}>{showFair ? formatOdds(probToAmerican(x.p), fmt) : formatPct(x.edge, 1)}</span>
            <span onClick={(ev) => ev.stopPropagation()}><PickButton o={altOpp(x)} compact /></span>
          </li>
        ))}
      </ul>
      {more > 0 && <button aria-expanded={open} onClick={() => setOpen(!open)} className="w-full border-t border-line py-2 text-left text-[13px] font-medium text-muted hover:text-fg">{open ? "Show fewer" : `${more} more ${more === 1 ? "rung" : "rungs"}`}</button>}
    </section>
  );
}

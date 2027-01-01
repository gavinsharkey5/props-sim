"use client";
import { useMemo } from "react";
import DataStatus from "@/components/DataStatus";
import { useParlayPicks } from "@/components/parlayPrice";
import { TeamLogo, cx } from "@/components/ui";
import { feeNote } from "@/lib/bookPrice";
import type { SlateBase } from "@/lib/data/provider";
import type { EvalProp } from "@/lib/evaluate";
import { BOARD_MARKETS, boardRows } from "@/lib/gameBoard";
import { shownLines } from "@/lib/gameLine";
import { pulledTime } from "@/lib/oddsAge";
import { useNow } from "@/lib/useNow";
import { BOOK_BY_KEY, type BookGameLine, type Team } from "@/lib/types";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { BookSelect, GameCards, MarketTabs, PlayerLines, PriceBox, TdLines, anyEdges, boxNote, useBoardBooks, usePlayerPopup } from "./PlayerBoard";

const signed = (n: number) => (n > 0 ? `+${n}` : n === 0 ? "PK" : String(n));

const COLS = "grid grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,74px))] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_repeat(3,88px)]";

/** Spread, moneyline and total for one game, away team on top. */
function GameLines({ lines, books, minMoney, away, home }: { lines?: BookGameLine[]; books: string[]; minMoney: number; away?: Team; home?: Team }) {
  const l = useMemo(() => shownLines(lines, books, minMoney), [lines, books, minMoney]);
  return (
    <div className="space-y-1.5">
      <div className={cx(COLS, "text-center text-[11px] font-medium text-muted")} aria-hidden><span /><span>Spread</span><span>Money</span><span>Total</span></div>
      {([["a", away], ["b", home]] as const).map(([k, team]) => {
        const pt = l.spread.point == null ? null : k === "a" ? 0 - l.spread.point : l.spread.point;
        const total = `${k === "a" ? "Over" : "Under"} ${l.total.point}`;
        return (
          <div key={k} className={COLS}>
            <span className="flex min-w-0 items-center gap-2 sm:gap-2.5"><TeamLogo team={team} size={28} /><span className="truncate text-[13px] font-medium text-fg max-[359px]:sr-only sm:text-[14px]" title={team?.name}><span className="sm:hidden">{team?.abbr}</span><span className="max-sm:hidden">{team?.name}</span></span></span>
            <PriceBox top={pt == null ? undefined : signed(pt)} p={l.spread[k]} what={`${team?.name} ${pt == null ? "spread" : signed(pt)}`} />
            <PriceBox p={l.ml[k]} what={`${team?.name} to win`} />
            <PriceBox top={l.total.point == null ? undefined : `${k === "a" ? "O" : "U"} ${l.total.point}`} p={l.total[k]} what={l.total.point == null ? "Total" : total} />
          </div>
        );
      })}
    </div>
  );
}

/** Every game on one page, like a sportsbook: spread, moneyline and total, or one player market at a time. Best price across your books, or one book. */
export default function GameBoard({ slate, evals }: { slate: SlateBase; evals: EvalProp[] }) {
  const sport = slate.sport, markets = BOARD_MARKETS[sport];
  const saved = useApp((s) => s.grid.boardTab), setGrid = useApp((s) => s.setGrid);
  const mine = useApp((s) => s.settings.myBooks);
  const prefs = useApp((s) => s.edgePrefs);
  const gameLines = useData((s) => s.odds[sport]?.gameLines);
  const now = useNow();
  const tab = markets.some(([k]) => k === saved) ? saved! : "games";
  const { book, books } = useBoardBooks(mine);
  const minMoney = prefs.minLiquidity ?? 10;
  const rows = useMemo(() => (tab === "games" ? null : boardRows(evals, tab, books, minMoney)), [evals, tab, books, minMoney]);
  const games = useMemo(() => [...slate.games].sort((a, b) => a.start.localeCompare(b.start)), [slate.games]);
  const shown = rows ? games.filter((g) => rows.has(g.id)) : games.filter((g) => gameLines?.[g.id]?.length);
  const floor = tab === "anytime_td" ? prefs.atdThreshold : prefs.threshold;
  const hasEdges = !!rows && anyEdges(rows);
  const newest = Object.values(gameLines ?? {}).flat().reduce((t, l) => (l.updated && l.updated > t ? l.updated : t), "");
  const note = tab === "games" ? (newest ? `Game lines as of ${pulledTime(newest, now)}` : "") : boxNote(hasEdges, floor, tab);
  const fees = feeNote(books);
  const { picks, toggle } = useParlayPicks(sport, evals, minMoney);
  const { openPlayer, popup } = usePlayerPopup();

  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <MarketTabs tabs={[["games", "Games"], ...markets]} value={tab} onChange={(k) => setGrid({ boardTab: k })} />
        <BookSelect books={mine} />
        <div className="ml-auto"><DataStatus sport={sport} /></div>
      </div>
      {note && <p className="mt-2 whitespace-nowrap text-[12px] text-muted">{note}</p>}
      {!shown.length ? (
        <p className="py-16 text-center text-[14px] text-muted">{book ? `No ${BOOK_BY_KEY[book]?.name} prices here yet. Try Best Price.` : "No prices posted yet."}</p>
      ) : (
        <GameCards slate={slate} games={shown}>
          {(g, away, home) => rows && tab === "anytime_td" ? <TdLines rows={rows.get(g.id)!} game={g} away={away} home={home} floor={floor} picks={picks} onPick={toggle} onPlayer={openPlayer} /> : rows ? <PlayerLines key={tab} rows={rows.get(g.id)!} floor={floor} picks={picks} onPick={toggle} onPlayer={openPlayer} /> : <GameLines lines={gameLines![g.id]} books={books} minMoney={minMoney} away={away} home={home} />}
        </GameCards>
      )}
      {fees && shown.length > 0 && <p className="mt-3 text-[12px] text-dim">{fees}</p>}
      {popup}
    </div>
  );
}

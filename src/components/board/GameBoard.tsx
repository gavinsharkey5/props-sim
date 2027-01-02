"use client";
import { useMemo } from "react";
import DataStatus from "@/components/DataStatus";
import { TeamLogo, cx } from "@/components/ui";
import { feeNote } from "@/lib/bookPrice";
import type { SlateBase } from "@/lib/data/provider";
import { shownLines } from "@/lib/gameLine";
import { pulledTime } from "@/lib/oddsAge";
import { useNow } from "@/lib/useNow";
import { BOOK_BY_KEY, type BookGameLine, type Team } from "@/lib/types";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { BookSelect, GameCards, PriceBox, useBoardBooks } from "./PlayerBoard";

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

/** Every game on one page, like a sportsbook: spread, moneyline and total. Best price across your books, or one book. Player markets live in Build a Parlay. */
export default function GameBoard({ slate }: { slate: SlateBase }) {
  const sport = slate.sport;
  const mine = useApp((s) => s.settings.myBooks);
  const minMoney = useApp((s) => s.edgePrefs.minLiquidity) ?? 10;
  const gameLines = useData((s) => s.odds[sport]?.gameLines);
  const now = useNow();
  const { book, books } = useBoardBooks(mine);
  const shown = useMemo(() => slate.games.filter((g) => gameLines?.[g.id]?.length).sort((a, b) => a.start.localeCompare(b.start)), [slate.games, gameLines]);
  const newest = Object.values(gameLines ?? {}).flat().reduce((t, l) => (l.updated && l.updated > t ? l.updated : t), "");
  const fees = feeNote(books);

  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <BookSelect books={mine} />
        <div className="ml-auto"><DataStatus sport={sport} /></div>
      </div>
      {newest && <p className="mt-2 whitespace-nowrap text-[12px] text-muted">Game lines as of {pulledTime(newest, now)}</p>}
      {!shown.length ? (
        <p className="py-16 text-center text-[14px] text-muted">{book ? `No ${BOOK_BY_KEY[book]?.name} prices here yet. Try Best Price.` : "No prices posted yet."}</p>
      ) : (
        <GameCards slate={slate} games={shown}>
          {(g, away, home) => <GameLines lines={gameLines![g.id]} books={books} minMoney={minMoney} away={away} home={home} />}
        </GameCards>
      )}
      {fees && shown.length > 0 && <p className="mt-3 text-[12px] text-dim">{fees}</p>}
    </div>
  );
}

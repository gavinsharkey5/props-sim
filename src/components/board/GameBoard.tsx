"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import DataStatus from "@/components/DataStatus";
import { betHref } from "@/components/edges/common";
import FitRow from "@/components/FitRow";
import InjuryTag from "@/components/InjuryTag";
import { IChevronDown } from "@/components/icons";
import { legLabel } from "@/components/boardLegs";
import { useParlayPicks } from "@/components/parlayPrice";
import type { PlayerSpot } from "@/components/player/PlayerDetail";
import PlayerPopup from "@/components/player/PlayerPopup";
import { PlayerPic, TAB_BAR, tabCls } from "@/components/plays/common";
import { BookBadge, TeamLogo, cx, fmtDay, fmtTime } from "@/components/ui";
import { feeNote, shortMoney } from "@/lib/bookPrice";
import type { SlateBase } from "@/lib/data/provider";
import type { EvalProp } from "@/lib/evaluate";
import { BOARD_MARKETS, boardRows, type BoardRow } from "@/lib/gameBoard";
import { shownLines, type GamePrice } from "@/lib/gameLine";
import { formatOdds, formatPct } from "@/lib/odds";
import { pulledTime } from "@/lib/oddsAge";
import { useNow } from "@/lib/useNow";
import { BOOK_BY_KEY, type BookGameLine, type Game, type Team } from "@/lib/types";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";

const SHOWN = 3; // players per game until See All
const NAMES = "sticky left-0 z-10 flex h-[46px] items-center gap-3 bg-[var(--color-panel)] pr-2"; // (not bg-panel: Daylight gives that a shadow) stays put while the prices slide under it
const PHONE_TAB: Record<string, string> = { pass_yds: "Pass Yds", rec_yds: "Rec Yds", rush_yds: "Rush Yds" }; // so the tabs fit without shrinking much
const signed = (n: number) => (n > 0 ? `+${n}` : n === 0 ? "PK" : String(n));

/** One price: what the bet is on top, then the odds and the book. A player's price goes in your parlay (`onPick`); a game's opens the book. */
function PriceBox({ top, p, hot, main, what, picked, onPick }: { top?: string; p?: GamePrice; picked?: boolean; onPick?: () => void; hot?: number | null /* the edge, when it's worth pointing out */; main?: boolean; what: string }) {
  const fmt = useApp((s) => s.settings.oddsFormat), state = useApp((s) => s.settings.betState);
  const box = "flex h-[46px] w-full min-w-0 flex-col items-center justify-center rounded-md border leading-tight tabular-nums";
  const go = p && betHref({ book: p.book, stake: 0 }, state);
  if (!p) return <span className={cx(box, "border-line text-dim")} aria-label={`${what}: no price`}>—</span>;
  const name = BOOK_BY_KEY[p.book]?.name ?? p.book, odds = formatOdds(p.odds, fmt);
  const about = `${what}, ${odds} at ${name}${hot != null ? `, ${formatPct(hot)} edge` : ""}${p.money != null ? `, ${shortMoney(p.money)} available` : ""}`;
  const inside = (
    <>
      {top && <span className={cx("whitespace-nowrap text-[12px]", picked ? "font-semibold" : main ? "font-semibold text-strong" : "text-muted")}>{top}</span>}
      <span className={cx("flex items-center gap-1 whitespace-nowrap text-[13.5px] font-bold", picked ? "" : hot != null ? "text-pos" : "text-strong")}>{odds}<BookBadge book={p.book} size="xs" iconOnly /></span>
    </>
  );
  const cls = cx(box, picked ? "border-pos bg-pos text-on-accent" : hot != null ? "border-pos bg-pos/20" : main ? "border-muted bg-panel-2" : "border-line-2 bg-panel-2/50", "hover:border-pos");
  if (onPick) return <button type="button" onClick={onPick} aria-pressed={!!picked} className={cls} title={`${about}. ${picked ? "In your parlay: click to remove" : "Add to your parlay"}`} aria-label={`${picked ? "Remove" : "Add"} ${about}`}>{inside}</button>;
  if (!go) return <span className={cls} title={about}>{inside}</span>;
  if (go.needsState) return <Link href={go.href} className={cls} title={`${about}. Set your state in Settings to open this bet`} aria-label={about}>{inside}</Link>;
  return <a href={go.href} target="_blank" rel="noopener noreferrer" className={cls} title={`${about}. Opens the book's site`} aria-label={about}>{inside}</a>;
}

/** "Ravens". College teams go by their abbreviation, since their full names are long. */
const nick = (t?: Team) => (t?.sport === "CFB" ? t.abbr : t?.name.split(" ").pop());

function GameHead({ game, away, home }: { game: Game; away?: Team; home?: Team }) {
  return (
    <div className="flex items-baseline justify-between gap-3 pb-2">
      <h2 className="min-w-0 truncate text-[14px] font-semibold text-strong" title={`${away?.name} @ ${home?.name}`}>{nick(away)} @ {nick(home)}</h2>
      <span className="shrink-0 whitespace-nowrap text-[12px] text-muted">{fmtDay(game.start)} · {fmtTime(game.start)}</span>
    </div>
  );
}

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

/** Players down the side, their overs across. The whole game slides sideways together, under the names. */
function PlayerLines({ rows, floor, picks, onPick, onPlayer }: { rows: BoardRow[]; floor: number; picks: string[]; onPick: (id: string) => void; onPlayer: (s: PlayerSpot) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <>
      <div className="no-scrollbar -mr-3 overflow-x-auto pr-3 sm:-mr-4 sm:pr-4" tabIndex={0} role="group" aria-label="Player prices">
        <div className="w-max min-w-full space-y-1.5">
          {shown.map(({ e, rungs }) => (
            <div key={e.player.id} className="flex items-center gap-1.5">
              <button type="button" aria-haspopup="dialog" onClick={() => onPlayer({ id: e.player.id, market: e.market.key, side: "over" })} className={cx(NAMES, "w-[142px] shrink-0 pl-0.5 text-left sm:w-[190px]")} title={`${e.player.name} game log`}>
                <PlayerPic name={e.player.name} team={e.team} src={e.player.headshot} size={34} />
                <span className="min-w-0 text-[13.5px] font-medium leading-tight text-fg hover:text-pos">
                  <span className="line-clamp-2">{e.player.name}</span><InjuryTag player={e.player} />
                </span>
              </button>
              {rungs.map((r) => { const id = `${e.player.id}|${legLabel(e.market, "over", r.line)}`; return (
                <div key={r.line} className="w-[74px] shrink-0">
                  <PriceBox top={r.label} p={r} picked={picks.includes(id)} onPick={() => onPick(id)} main={r.main && !e.market.binary} hot={r.edge != null && r.edge > 0 && r.edge * 100 >= floor ? r.edge : null}
                    what={e.market.binary ? `${e.player.name} anytime touchdown` : `${e.player.name} ${r.main ? `over ${r.line}` : r.label} ${e.market.label}`} />
                </div>
              ); })}
            </div>
          ))}
        </div>
      </div>
      {rows.length > SHOWN && (
        <button onClick={() => setAll(!all)} aria-expanded={all} className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold text-pos hover:bg-panel-2">
          {all ? "Show Less" : `See All ${rows.length}`}<IChevronDown className={cx("h-3.5 w-3.5", all && "rotate-180")} />
        </button>
      )}
    </>
  );
}

/** Every game on one page, like a sportsbook: spread, moneyline and total, or one player market at a time. Best price across your books, or one book. */
export default function GameBoard({ slate, evals }: { slate: SlateBase; evals: EvalProp[] }) {
  const sport = slate.sport, markets = BOARD_MARKETS[sport];
  const saved = useApp((s) => s.grid.boardTab), one = useApp((s) => s.grid.boardBook), setGrid = useApp((s) => s.setGrid);
  const mine = useApp((s) => s.settings.myBooks);
  const prefs = useApp((s) => s.edgePrefs);
  const gameLines = useData((s) => s.odds[sport]?.gameLines);
  const now = useNow();
  const tab = markets.some(([k]) => k === saved) ? saved! : "games";
  const book = one && mine.includes(one) ? one : "";
  const books = useMemo(() => (book ? [book] : mine), [book, mine]);
  const minMoney = prefs.minLiquidity ?? 10;
  const rows = useMemo(() => (tab === "games" ? null : boardRows(evals, tab, books, minMoney)), [evals, tab, books, minMoney]);
  const games = useMemo(() => [...slate.games].sort((a, b) => a.start.localeCompare(b.start)), [slate.games]);
  const shown = rows ? games.filter((g) => rows.has(g.id)) : games.filter((g) => gameLines?.[g.id]?.length);
  const floor = tab === "anytime_td" ? prefs.atdThreshold : prefs.threshold;
  const hasEdges = !!rows && [...rows.values()].some((l) => l.some((r) => r.rungs.some((x) => x.edge != null)));
  const newest = Object.values(gameLines ?? {}).flat().reduce((t, l) => (l.updated && l.updated > t ? l.updated : t), "");
  const note = tab === "games" ? `Game lines update about hourly${newest ? `, last at ${pulledTime(newest, now)}` : ""}` : [hasEdges && `Green box: ${floor}%+ edge`, tab !== "anytime_td" && "Outlined: main line"].filter(Boolean).join(" · ");
  const fees = feeNote(books);
  const { picks, toggle } = useParlayPicks(sport, evals, minMoney);
  const [player, setPlayer] = useState<PlayerSpot | null>(null); // whose game log is open over the board
  // the pop-up gets its own step in the browser's history, so a phone's back swipe closes it instead of leaving the board
  const openPlayer = (s: PlayerSpot) => { window.history.pushState({ ...window.history.state }, ""); setPlayer(s); };
  useEffect(() => {
    if (!player) return;
    const back = () => setPlayer(null);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [player]);

  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <FitRow className="w-full items-center sm:w-auto">
          <div role="tablist" aria-label="Market" className={cx("flex max-sm:w-full max-sm:shrink-0 max-sm:min-w-max", TAB_BAR)}>
            {([["games", "Games"], ...markets] as [string, string][]).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setGrid({ boardTab: k })} className={cx(tabCls(tab === k), "max-sm:flex-1")}>{PHONE_TAB[k] ? <><span className="sm:hidden">{PHONE_TAB[k]}</span><span className="max-sm:hidden">{label}</span></> : label}</button>
            ))}
          </div>
        </FitRow>
        <select aria-label="Book" value={book} onChange={(ev) => setGrid({ boardBook: ev.target.value })} className="h-9 rounded-lg border border-line bg-panel px-2.5 text-[13px] font-semibold text-fg outline-none">
          <option value="">Best Price</option>
          {mine.map((k) => <option key={k} value={k}>{BOOK_BY_KEY[k]?.name ?? k}</option>)}
        </select>
        <div className="ml-auto"><DataStatus sport={sport} /></div>
      </div>
      {note && <p className="mt-2 whitespace-nowrap text-[12px] text-muted">{note}</p>}
      {!shown.length ? (
        <p className="py-16 text-center text-[14px] text-muted">{book ? `No ${BOOK_BY_KEY[book]?.name} prices here yet. Try Best Price.` : "No prices posted yet."}</p>
      ) : (
        <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
          {shown.map((g) => {
            const away = slate.teams[g.awayId], home = slate.teams[g.homeId];
            return (
              <section key={g.id} aria-label={`${away?.name} at ${home?.name}`} className="min-w-0 overflow-hidden rounded-xl border border-line bg-panel p-3 sm:p-4">
                <GameHead game={g} away={away} home={home} />
                {rows ? <PlayerLines key={tab} rows={rows.get(g.id)!} floor={floor} picks={picks} onPick={toggle} onPlayer={openPlayer} /> : <GameLines lines={gameLines![g.id]} books={books} minMoney={minMoney} away={away} home={home} />}
              </section>
            );
          })}
        </div>
      )}
      {fees && shown.length > 0 && <p className="mt-3 text-[12px] text-dim">{fees}</p>}
      {player && <PlayerPopup spot={player} onSpot={setPlayer} onClose={() => window.history.back()} />}
    </div>
  );
}

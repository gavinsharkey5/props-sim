"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NO_PARLAY, legLabel } from "@/components/boardLegs";
import { betHref } from "@/components/edges/common";
import FitRow from "@/components/FitRow";
import InjuryTag from "@/components/InjuryTag";
import { IChevronDown } from "@/components/icons";
import type { PlayerSpot } from "@/components/player/PlayerDetail";
import PlayerPopup from "@/components/player/PlayerPopup";
import { EmptyNote, AllBooksButtons, PlayerPic, TAB_BAR, tabCls, useBooksFilter, usePopup } from "@/components/plays/common";
import { BookBadge, TeamLogo, cx, fmtDay, fmtTime } from "@/components/ui";
import { shortMoney } from "@/lib/bookPrice";
import type { SlateBase } from "@/lib/data/provider";
import type { EvalProp } from "@/lib/evaluate";
import { BOARD_MARKETS, boardRows, type BoardRow } from "@/lib/gameBoard";
import type { GamePrice } from "@/lib/gameLine";
import { formatOdds, formatPct } from "@/lib/odds";
import { BOOK_BY_KEY, type Game, type Team } from "@/lib/types";
import { useApp } from "@/store/app";

const SHOWN = 3; // players per game until See All
const NAMES = "sticky left-0 z-10 flex h-[46px] items-center gap-3 bg-[var(--color-panel)] pr-2"; // (not bg-panel: Daylight gives that a shadow) stays put while the prices slide under it
const TD_SHOWN = 4; // per team
const PHONE_TAB: Record<string, string> = { Rebounds: "Reb", Assists: "Ast" }; // where Build's list has more tabs than fit

/** One price: what the bet is on top, then the odds and the book. A player's price goes in your parlay (`onPick`); a game's opens the book. */
export function PriceBox({ top, p, hot, main, what, picked, onPick }: { top?: string; p?: GamePrice; picked?: boolean; onPick?: () => void; hot?: number | null /* the edge, when it's worth pointing out */; main?: boolean; what: string }) {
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

export function GameHead({ game, away, home }: { game: Game; away?: Team; home?: Team }) {
  return (
    <div className="flex items-baseline justify-between gap-3 pb-2">
      <h2 className="min-w-0 truncate text-[14px] font-semibold text-strong" title={`${away?.name} @ ${home?.name}`}>{nick(away)} @ {nick(home)}</h2>
      <span className="shrink-0 whitespace-nowrap text-[12px] text-muted">{fmtDay(game.start)} · {fmtTime(game.start)}</span>
    </div>
  );
}

/** Players down the side, their overs across. The whole game slides sideways together, under the names. */
export function PlayerLines({ rows, floor, picks, onPick, onPlayer }: { rows: BoardRow[]; floor: number; picks: string[]; onPick: (id: string) => void; onPlayer: (s: PlayerSpot) => void }) {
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
        <SeeAll all={all} n={rows.length} onClick={() => setAll(!all)} />
      )}
    </>
  );
}

/** Anytime touchdowns: one price per player, so the two teams sit side by side, likeliest scorers first. */
export function TdLines({ rows, game, away, home, floor, picks, onPick, onPlayer }: { rows: BoardRow[]; game: Game; away?: Team; home?: Team; floor: number; picks: string[]; onPick: (id: string) => void; onPlayer: (s: PlayerSpot) => void }) {
  const [all, setAll] = useState(false);
  const sides = [away, home].map((team, i) => ({ team, list: rows.filter((r) => (r.e.team.id === game.awayId) === (i === 0)) }));
  return (
    <div className="@container">
      <div className="grid grid-cols-2 gap-x-3 @[560px]:gap-x-8">
        {sides.map(({ team, list }, i) => (
          <div key={i} className="min-w-0">
            <h3 className="flex items-center gap-2 border-b border-line pb-2 text-[13px] font-semibold text-muted"><TeamLogo team={team} size={20} /><span className="truncate">{nick(team)}</span></h3>
            {list.length === 0 && <p className="py-3 text-[13px] text-dim">No prices yet.</p>}
            {(all ? list : list.slice(0, TD_SHOWN)).map(({ e, rungs: [r] }) => { const id = `${e.player.id}|${legLabel(e.market, "over", r.line)}`; return (
              <div key={e.player.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line/60 py-2 last:border-0 @[560px]:flex-nowrap">
                <button type="button" aria-haspopup="dialog" onClick={() => onPlayer({ id: e.player.id, market: e.market.key, side: "over" })} title={`${e.player.name} game log`} className="flex w-full min-w-0 items-center gap-2 text-left @[560px]:w-auto @[560px]:flex-1 @[560px]:gap-3">
                  <PlayerPic name={e.player.name} team={e.team} src={e.player.headshot} size={34} />
                  <span className="min-w-0 text-[13.5px] font-medium leading-tight text-fg hover:text-pos"><span className="line-clamp-2">{e.player.name}</span><InjuryTag player={e.player} /></span>
                </button>
                <div className="w-full shrink-0 @[560px]:w-[112px]">
                  <PriceBox top={r.p != null ? `${(r.p * 100).toFixed(0)}% to Score` : undefined} p={r} picked={picks.includes(id)} onPick={() => onPick(id)} hot={r.edge != null && r.edge > 0 && r.edge * 100 >= floor ? r.edge : null} what={`${e.player.name} anytime touchdown`} />
                </div>
              </div>
            ); })}
          </div>
        ))}
      </div>
      {sides.some((s) => s.list.length > TD_SHOWN) && <SeeAll all={all} n={rows.length} onClick={() => setAll(!all)} />}
    </div>
  );
}

function SeeAll({ all, n, onClick }: { all: boolean; n: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={all} className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold text-pos hover:bg-panel-2">
      {all ? "Show Less" : `See All ${n}`}<IChevronDown className={cx("h-3.5 w-3.5", all && "rotate-180")} />
    </button>
  );
}

/** The market buttons over a board. */
export function MarketTabs({ tabs, value, onChange, tight }: { tight?: boolean /* shorter names on phones */; tabs: [string, string][]; value: string; onChange: (k: string) => void }) {
  return (
    <FitRow className="w-full items-center sm:w-auto">
      <div role="tablist" aria-label="Market" className={cx("flex max-sm:w-full max-sm:shrink-0 max-sm:min-w-max", TAB_BAR)}>
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={cx(tabCls(value === k), "max-sm:flex-1")}>{tight && PHONE_TAB[label] ? <><span className="sm:hidden">{PHONE_TAB[label]}</span><span className="max-sm:hidden">{label}</span></> : label}</button>
        ))}
      </div>
    </FitRow>
  );
}

/** The one book a board is set to show ("" for the best price), and the books its prices come from. */
export function useBoardBooks(books: string[]) {
  const one = useApp((s) => s.grid.boardBook);
  const book = one && books.includes(one) ? one : "";
  return { book, books: useMemo(() => (book ? [book] : books), [book, books]) };
}

export function BookSelect({ books }: { books: string[] }) {
  const setGrid = useApp((s) => s.setGrid), { book } = useBoardBooks(books);
  return (
    <select aria-label="Book" value={book} onChange={(ev) => setGrid({ boardBook: ev.target.value })} className="h-9 rounded-lg border border-line bg-panel px-2.5 text-[13px] font-semibold text-fg outline-none">
      <option value="">Best Price</option>
      {books.map((k) => <option key={k} value={k}>{BOOK_BY_KEY[k]?.name ?? k}</option>)}
    </select>
  );
}

/** Phones: which prices Build's board shows (the best, or one book's) and which books count toward the best, in one menu. */
function PricesMenu({ books }: { books: string[] }) {
  const { open, setOpen, ref } = usePopup();
  const setGrid = useApp((s) => s.setGrid), { book } = useBoardBooks(books);
  const { mine, hidden, setHidden } = useBooksFilter();
  const all = mine.filter((k) => !NO_PARLAY.has(k)), some = all.some((k) => hidden.includes(k));
  const show = (k: string) => { setGrid({ boardBook: k }); setOpen(false); };
  return (
    <div ref={ref} className="shrink-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Prices: ${book ? BOOK_BY_KEY[book]?.name : `best of ${books.length} books`}`} className={cx("flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] font-semibold text-fg", open ? "bg-panel-2" : "bg-panel")}>
        {book ? BOOK_BY_KEY[book]?.name : <span>Best of <span className={cx(some && "text-warn")}>{books.length}</span></span>}<IChevronDown className="h-3 w-3 text-dim" />
      </button>
      {open && (
        <div className="absolute inset-x-3 z-30 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-line-2 bg-panel p-3 text-[13.5px] shadow-2xl">
          <button type="button" aria-pressed={!book} onClick={() => show("")} className={cx("flex h-10 w-full items-center justify-between rounded-lg px-2.5 font-semibold", book ? "text-fg" : "bg-line-2 text-strong")}>Best Price{!book && <span className="text-[12px] text-pos">Showing</span>}</button>
          <p className="px-2.5 pb-1 pt-3 text-[12px] text-dim">Checked books count toward the best price.</p>
          <AllBooksButtons books={all} hidden={hidden} onChange={setHidden} className="my-1.5" />
          {all.map((k) => { const on = !hidden.includes(k), name = BOOK_BY_KEY[k]?.name ?? k; return (
            <div key={k} className={cx("flex h-10 items-center justify-between gap-3 rounded-lg pl-2.5", book === k && "bg-line-2")}>
              <label className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                <input type="checkbox" checked={on} onChange={() => setHidden(on ? [...hidden, k] : hidden.filter((x) => x !== k))} className="h-4 w-4 shrink-0 accent-[var(--color-fg)]" />
                <BookBadge book={k} size="sm" className="text-fg max-sm:text-[13px]!" />
              </label>
              {on && <button type="button" aria-label={`Show only ${name}`} aria-pressed={book === k} onClick={() => show(k)} className="h-full shrink-0 px-2.5 text-[12px] font-semibold text-pos">{book === k ? "Showing" : "Only"}</button>}
            </div>
          ); })}
        </div>
      )}
    </div>
  );
}

export const anyEdges = (rows: Map<string, BoardRow[]>) => [...rows.values()].some((l) => l.some((r) => r.rungs.some((x) => x.edge != null)));
/** What the box colors mean. */
export const boxNote = (edges: boolean, floor: number, market: string, tdFloor?: number /* when touchdowns on the same page use another minimum */) => [edges && `Green box: ${floor}%+ edge${tdFloor != null ? `, ATD ${tdFloor}%+` : ""}`, market !== "anytime_td" && "Outlined: main line"].filter(Boolean).join(" · ");

/** A card per game: two across on a computer, or one where the board shares the page. */
export function GameCards({ slate, games, single, children }: { slate: SlateBase; games: Game[]; single?: boolean; children: (g: Game, away?: Team, home?: Team) => ReactNode }) {
  return (
    <div className={cx("mt-3 grid grid-cols-1 items-start gap-3", !single && "lg:grid-cols-2")}>
      {games.map((g) => {
        const away = slate.teams[g.awayId], home = slate.teams[g.homeId];
        return (
          <section key={g.id} aria-label={`${away?.name} at ${home?.name}`} className="min-w-0 overflow-hidden rounded-xl border border-line bg-panel p-3 sm:p-4">
            <GameHead game={g} away={away} home={home} />
            {children(g, away, home)}
          </section>
        );
      })}
    </div>
  );
}

/** A player's game log over the board. */
export function usePlayerPopup() {
  const [player, setPlayer] = useState<PlayerSpot | null>(null); // whose game log is open over the board
  // the pop-up gets its own step in the browser's history, so a phone's back swipe closes it instead of leaving the board
  const openPlayer = (s: PlayerSpot) => { window.history.pushState({ ...window.history.state }, ""); setPlayer(s); };
  useEffect(() => {
    if (!player) return;
    const back = () => setPlayer(null);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [player]);
  return { openPlayer, popup: player && <PlayerPopup spot={player} onSpot={setPlayer} onClose={() => window.history.back()} /> };
}

/** Build a Parlay as a board: one market or all of them, a card per game, every price a leg to tap. */
export default function PlayerBoard({ slate, evals, books: takers, picks, onPick, lead, stake, onTab }: {
  onTab: (market: string) => void; // keeps the list on the same market
  slate: SlateBase; evals: EvalProp[]; books: string[] /* yours that take parlays */; picks: string[]; onPick: (id: string) => void;
  lead: ReactNode /* the Board / List switch */; stake: ReactNode /* units per parlay, on phones */;
}) {
  const markets = BOARD_MARKETS[slate.sport];
  const saved = useApp((s) => s.grid.boardTab), setGrid = useApp((s) => s.setGrid), prefs = useApp((s) => s.edgePrefs);
  const tab = markets.some(([k]) => k === saved) ? saved! : "all"; // opens on All, like the list
  const { book, books } = useBoardBooks(takers);
  const sections = useMemo(() => BOARD_MARKETS[slate.sport].filter(([k]) => tab === "all" || k === tab).map(([market, label]) => ({ market, label, rows: boardRows(evals, market, books, prefs.minLiquidity ?? 10) })), [slate.sport, evals, tab, books, prefs.minLiquidity]);
  const games = useMemo(() => slate.games.filter((g) => sections.some((s) => s.rows.has(g.id))).sort((a, b) => a.start.localeCompare(b.start)), [slate.games, sections]);
  const floorOf = (market: string) => (market === "anytime_td" ? prefs.atdThreshold : prefs.threshold);
  const { openPlayer, popup } = usePlayerPopup();
  const tdFloor = tab === "all" && markets.some(([k]) => k === "anytime_td") && prefs.atdThreshold !== prefs.threshold ? prefs.atdThreshold : undefined;
  const note = boxNote(sections.some((s) => anyEdges(s.rows)), floorOf(tab), tab, tdFloor);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <FitRow className="w-full items-center gap-1.5 sm:contents">
          {lead}
          <div className="shrink-0 sm:hidden"><PricesMenu books={takers} /></div>
          <div className="ml-auto shrink-0 sm:hidden">{stake}</div>
        </FitRow>
        <div className="max-sm:hidden sm:order-last"><BookSelect books={takers} /></div>
        <MarketTabs tight tabs={[["all", "All"], ...markets]} value={tab} onChange={(k) => { setGrid({ boardTab: k }); onTab(k); }} />
      </div>
      {note && <p className="mt-2 whitespace-nowrap text-[12px] text-muted">{note}</p>}
      {games.length ? (
        <GameCards single slate={slate} games={games}>
          {(g, away, home) => (
            <div className="space-y-5">
              {sections.filter((s) => s.rows.has(g.id)).map(({ market, label, rows }) => {
                const shared = { rows: rows.get(g.id)!, floor: floorOf(market), picks, onPick, onPlayer: openPlayer };
                return (
                  <div key={market}>
                    {tab === "all" && <h3 className="mb-2 border-b border-line pb-1.5 text-[13px] font-semibold text-strong">{label}</h3>}
                    {market === "anytime_td" ? <TdLines {...shared} game={g} away={away} home={home} /> : <PlayerLines {...shared} />}
                  </div>
                );
              })}
            </div>
          )}
        </GameCards>
      )
        : <p className="py-16 text-center text-[14px] text-muted"><EmptyNote on={takers.length}>{book ? `No ${BOOK_BY_KEY[book]?.name} prices here yet. Try Best Price.` : "No prices posted yet."}</EmptyNote></p>}
      {popup}
    </div>
  );
}

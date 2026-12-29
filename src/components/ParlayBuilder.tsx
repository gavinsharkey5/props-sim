"use client";
import { parlayProb } from "@/lib/sgpCorr";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { americanToDecimal, decimalToAmerican, formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import { BookBadge, cx } from "./ui";
import { ISearch, IX } from "./icons";
import PhoneSearch from "./PhoneSearch";
import { PlayerPhoto, money } from "./plays/common";
import { LowMinutesTag } from "./LowMinutes";
import { MissingBooks } from "./ParlaySlipCard";
import { BetLink, PlacedToggle, usePlaced } from "./edges/common";
import { parlayLink } from "@/lib/parlayLink";
import { useApp } from "@/store/app";
import { currentParlay, useParlaySlip } from "@/store/parlaySlip";
import { SortTh, oddsKey, useSort, type SortState } from "./sortable";
import { legText, type Leg } from "./ParlayBoard";
import { groupOf, type PlayGroup } from "@/lib/markets";
import { hitLabel, rankRate, recentHit } from "@/lib/recent";

/** One bet (player + label) with every book's price for it. */
interface LegGroup { id: string; first: Leg; p: number; byBook: Map<string, Leg>; best: Leg }

const legId = (l: Leg) => `${l.e.player.id}|${l.label}`;
/** A leg without its market: "o16.5", "Yes". */
const shortText = (l: Leg) => legText(l).replace(` ${l.e.market.label}`, "");
/** Short market names, so the line and market always sit on one line on phones. Markets not listed use their own short name. */
const PHONE: Record<string, string> = {
  rush_yds: "Rush Yds", rec_yds: "Rec Yds", rec: "Recs", pass_yds: "Pass Yds", pass_cmp: "Pass Comp", rush_att: "Rush Att", pass_att: "Pass Att",
  pass_td: "Pass TDs", pass_int: "INTs", rush_rec_yds: "Rush+Rec Yds", pass_rush_yds: "Pass+Rush Yds", rec_long: "Long Rec", rush_long: "Long Rush",
  pass_long: "Long Comp", kick_pts: "Kick Pts",
};
/** "o14.5 Rec Yds", "ATD". */
export const phoneText = (l: Leg) => {
  const m = l.e.market, name = PHONE[m.key] ?? m.short;
  return m.key === "anytime_td" ? name : m.binary ? `${name} ${sideOf(l) === "over" ? "Yes" : "No"}` : `${/^[ou][\d.]+/.exec(l.label)?.[0] ?? ""} ${name}`.trim();
};
/** The buttons above the list. Football splits by stat; NBA has none of those, so it splits by main and alt lines. */
export type LegTab = PlayGroup | "main" | "alt";
const FOOTBALL_TABS: [LegTab, string][] = [["all", "All"], ["pass", "Passing"], ["rush", "Rushing"], ["rec", "Receiving"], ["td", "ATD"], ["other", "Other"]];
const NBA_TABS: [LegTab, string][] = [["all", "All"], ["main", "Main"], ["alt", "Alt"]];
/** The button a leg sits under. */
export const legTab = (l: Leg): Exclude<LegTab, "all"> => (l.e.player.sport !== "NBA" ? groupOf(l.e.market.key) : l.type === "alt" ? "alt" : "main");
const PAGE = 40;
type LegSide = "over" | "under";
/** Over or under (Yes / No for binary markets). */
const sideOf = (l: Leg): LegSide => l.side ?? (/^u\d|\sNo$/.test(l.label) ? "under" : "over");
const lineOf = (l: Leg) => l.line ?? (parseFloat(l.label.slice(1)) || 0);
/** The book's own link for one leg at its price. */
const linkOf = (l: Leg) => {
  const over = sideOf(l) === "over", atd = l.e.market.key === "anytime_td";
  const b = l.e.books.find((x) => x.book === l.book && (over ? x.over : x.under) === l.odds && (atd || x.line === lineOf(l)));
  return over ? b?.overLink : b?.underLink;
};
/** Estimated legs (no projection) have no edge, so they show a dash. */
const edgeText = (l: Leg) => (l.est ? "–" : formatPct(l.edge));
const legEdgeCls = (l: Leg) => (l.est ? "text-dim" : edgeCls(l.edge));
/** Last 10 games against a leg's own line and side. */
const lately = (l: Leg) => recentHit(l.e, lineOf(l), sideOf(l));
const latelyCls = (l: Leg) => { const r = lately(l).rate; return r == null ? "text-dim" : r >= 0.6 ? "font-semibold text-pos" : "text-fg"; };
/** Order for legs without a projection: the main line first, then overs, then the ones hitting most often. */
export const estOrder = (a: Leg, b: Leg) => Number(!!b.isMain) - Number(!!a.isMain) || Number(sideOf(a) === "under") - Number(sideOf(b) === "under") || (rankRate(lately(b)) ?? -1) - (rankRate(lately(a)) ?? -1);
const hitText = (l: Leg, p: number) => `${l.est ? "~" : ""}${(p * 100).toFixed(0)}%`;
const EST_HELP = "No projection for this player. The chance comes from the books' prices, so there is no edge to show.";
const edgeCls = (e: number) => (e <= 0 ? "font-semibold text-neg" : e >= 0.5 ? "font-bold text-up" : "font-semibold text-pos");
/** A leg's market on the player page, with a way back here. */
export const gameLogHref = (l: Leg) => `/player/${l.e.player.id}?market=${l.e.market.key}&line=${lineOf(l)}&side=${sideOf(l)}&from=build`;
/** How the list looked when a headshot was clicked, so coming back lands on the same spot. */
interface View { q: string; type: LegTab; limit: number; open: Set<string>; sideBy: Record<string, LegSide>; sort: SortState; y: number; search: boolean; onPhone: boolean; listY: number }
let leftAt: View | null = null;
/** One player + market with every rung (line and side) you can add. */
interface Family { id: string; first: Leg; rows: LegGroup[]; best: LegGroup }

/** One entry per bet, with its price at each book and the best one. */
export function groupLegs(legs: Leg[]): LegGroup[] {
  const m = new Map<string, LegGroup>();
  for (const l of legs) {
    const id = legId(l);
    const g = m.get(id);
    if (!g) { m.set(id, { id, first: l, p: l.p, byBook: new Map([[l.book, l]]), best: l }); continue; }
    const cur = g.byBook.get(l.book);
    if (!cur || l.odds > cur.odds) g.byBook.set(l.book, l);
    if (l.odds > g.best.odds) g.best = l;
  }
  return [...m.values()];
}

/**
 * Build your own parlay: pick legs from the best ones (sorted by chance x edge), and see what the parlay pays
 * at every book that offers all of them, with the chance to hit, fair odds, EV and a suggested stake.
 */
export default function ParlayBuilder({ free, pool: listed, findHidden, priceFrom, books: myBooks, picks, setPicks, fmt, stakeOf, stars, legHitLabel, mixed, pricedAt }: {
  free?: boolean /* no projections: last-10 results stand in for the edge, and there is no EV */; pool: Leg[]; findHidden?: (name: string) => Leg[] /* lines a name search finds outside the star, game and edge filters */; priceFrom: Leg[] /* your picked legs at every book, whatever the filters */; books: string[]; picks: string[]; setPicks: (ids: string[]) => void; fmt: OddsFormat;
  stakeOf: (odds: number, ev: number, legs?: Leg[]) => number; stars?: Set<string>; legHitLabel: string;
  pricedAt?: string; // when these prices were pulled
  mixed?: boolean; // legs from main lines, alt lines and Anytime TDs together: show the stat buttons and tags
}) {
  const sport = useApp((st) => st.sport);
  const [back] = useState(leftAt); // set when you come back from a player's game log
  const [q, setQ] = useState(back?.q ?? "");
  const [pickedTab, setType] = useState<LegTab>(back?.type ?? "all");
  const [limit, setLimit] = useState(back?.limit ?? PAGE);
  const [searching, setSearching] = useState(back?.search ?? false); // the full-screen search on phones
  const searchInput = useRef<HTMLInputElement>(null), searchList = useRef<HTMLDivElement>(null);
  const [onPhone, setOnPhone] = useState(back?.onPhone ?? false); // the search was typed in the full-screen search
  const pageList = useRef<HTMLDivElement>(null);
  const [holdHeight, setHoldHeight] = useState<number>(); // keeps the page as tall as it was while the search covers it
  const search = (text: string) => { setQ(text); setLimit(PAGE); searchList.current?.scrollTo(0, 0); };
  /** iPhones only raise the keyboard when the box is focused during the tap itself. */
  const openSearch = () => { flushSync(() => { setHoldHeight(pageList.current?.offsetHeight); setOnPhone(true); setSearching(true); }); searchInput.current?.focus(); };
  useEffect(() => {
    if (!back) return;
    leftAt = null;
    const id = requestAnimationFrame(() => window.scrollTo(0, back.y));
    return () => cancelAnimationFrame(id);
  }, [back]);

  // searching a name also finds players and markets the star, game or edge filters leave out
  const pool = useMemo(() => {
    const t = q.trim().toLowerCase();
    const extra = t.length >= 2 && findHidden ? findHidden(t) : [];
    return extra.length ? [...listed, ...extra] : listed;
  }, [listed, findHidden, q]);
  // rungs under the minimum hit chance come last, so they never become the bet a row suggests
  const groups = useMemo(() => {
    return groupLegs(pool).sort((a, b) => Number(!!a.first.long) - Number(!!b.first.long) || Number(!!a.first.est) - Number(!!b.first.est) || (a.first.est && b.first.est ? estOrder(a.first, b.first) : b.p * b.best.edge - a.p * a.best.edge));
  }, [pool]);
  // your picks come from the whole board, so they stay put when a filter or search hides them from the list
  const pickedById = useMemo(() => new Map(groupLegs(priceFrom.filter((l) => picks.includes(legId(l)) && myBooks.includes(l.book))).map((g) => [g.id, g])), [priceFrom, picks, myBooks]);
  const byId = useMemo(() => new Map([...groups.map((g) => [g.id, g] as const), ...pickedById]), [groups, pickedById]);

  const chosen = picks.map((id) => pickedById.get(id)).filter((g): g is LegGroup => !!g);
  const missing = picks.length - chosen.length; // picked legs no longer on the board (line moved or game started)
  const players = new Set(chosen.map((g) => g.first.e.player.id));
  const sameGame = new Set(chosen.map((g) => g.first.e.game.id)).size < chosen.length;
  const est = chosen.some((g) => g.first.est); // a leg without a projection: the chance is a guess and EV is unknown
  const pAll = parlayProb(chosen.map((g) => g.first)); // same-game legs allow for how they move together

  const typeCount = useMemo(() => { const c: Partial<Record<LegTab, number>> = { all: groups.length }; for (const g of groups) { const k = legTab(g.first); c[k] = (c[k] ?? 0) + 1; } return c; }, [groups]);
  const tabs = (sport === "NBA" ? NBA_TABS : FOOTBALL_TABS).filter(([k]) => k !== "other" || typeCount.other); // NFL lists no "other" markets
  const type = tabs.some(([k]) => k === pickedTab) ? pickedTab : "all"; // the sport changed under the picked button
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return groups.filter((g) => (type === "all" || legTab(g.first) === type)
      && (!t || `${g.first.e.player.name} ${g.first.e.team.abbr} ${g.first.label} ${legText(g.first)} ${g.first.e.market.label}`.toLowerCase().includes(t)));
  }, [groups, q, type]);

  const lacks = (book: string) => chosen.filter((g) => !g.byBook.has(book)).map((g) => g.id);
  /** Your books that can't take the whole parlay, the closest first. */
  const partial = chosen.length < 2 ? [] : myBooks.map((book) => ({ book, missing: lacks(book) })).filter((b) => b.missing.length).sort((a, b) => a.missing.length - b.missing.length);

  // every book offering all the picked legs, best EV first
  const offers = (() => {
    if (chosen.length < 2) return [];
    const books = myBooks.filter((b) => !lacks(b).length);
    const p = pAll;
    return books.map((book) => {
      const legs = chosen.map((g) => g.byBook.get(book)!);
      const dec = legs.reduce((a, l) => a * americanToDecimal(l.odds), 1);
      return { book, legs, dec, odds: decimalToAmerican(dec), p, ev: p * dec - 1 };
    }).sort((a, b) => b.ev - a.ev);
  })();

  // keep the Slip button's copy of this parlay up to date
  const slipCopy = picks.length > 0 && !chosen.length ? null : JSON.stringify({ // picks from another sport or hidden by filters: leave the saved copy alone
    legs: chosen.map((g) => ({ id: g.id, name: g.first.e.player.name, text: phoneText(g.first), photo: g.first.e.player.headshot, team: g.first.e.team })), pricedAt, partial,
    offers: [...offers].sort((a, b) => b.dec - a.dec).map((o) => ({ book: o.book, odds: o.odds, dec: o.dec, stake: stakeOf(o.odds, o.ev, o.legs), link: parlayLink(o.book, o.legs.map(linkOf)) ?? undefined })),
  });
  useEffect(() => {
    if (!slipCopy) return;
    const { parlay, save } = useParlaySlip.getState();
    const next = JSON.parse(slipCopy);
    // a game or filter hides some of the legs here: keep the fuller copy rather than price part of the parlay
    if (missing > 0 && (currentParlay(parlay, picks)?.legs.length ?? 0) > next.legs.length) return;
    save(picks.length ? { ...next, savedAt: Date.now() } : null);
  }, [slipCopy, picks, missing]);

  const isPlaced = usePlaced();
  const offerKey = (book: string) => `parlay|${book}|${[...picks].sort().join("+")}`;
  // group the legs by player + market; the first group seen is the family's best (groups come sorted by chance x edge)
  const families = useMemo(() => {
    const m = new Map<string, Family>();
    for (const g of filtered) {
      const id = `${g.first.e.player.id}|${g.first.e.market.key}`;
      const f = m.get(id);
      if (f) f.rows.push(g); else m.set(id, { id, first: g.first, rows: [g], best: g });
    }
    return [...m.values()];
  }, [filtered]);
  const famOf = (gid: string) => { const g = byId.get(gid); return g ? `${g.first.e.player.id}|${g.first.e.market.key}` : ""; };
  const pickedIn = (f: Family) => f.rows.find((g) => picks.includes(g.id));
  const famSort = useSort(families, {
    player: (f) => f.first.e.player.name, market: (f) => f.first.e.market.label, bet: (f) => lineOf((pickedIn(f) ?? f.best).first), price: (f) => oddsKey((pickedIn(f) ?? f.best).best.odds), edge: (f) => { const g = pickedIn(f) ?? f.best; if (free) return lately(g.first).rate; return g.first.est ? null : g.best.edge; }, hit: (f) => f.best.p,
    lines: (f) => f.rows.length, added: (f) => (pickedIn(f) ? 1 : 0),
  }, ["player", "market"], back?.sort);
  const [open, setOpen] = useState<Set<string>>(back?.open ?? new Set());
  const [sideBy, setSideBy] = useState<Record<string, LegSide>>(back?.sideBy ?? {});
  /** The headshot opens that player's game log for the leg's market. */
  const photo = (l: Leg) => (
    <Link href={gameLogHref(l)} onClick={(ev) => { ev.stopPropagation(); leftAt = { q, type, limit, open, sideBy, sort: famSort.sort, y: window.scrollY, search: searching, onPhone, listY: searchList.current?.scrollTop ?? 0 }; }}
      title={`${l.e.player.name}: ${l.e.market.label} game log`} aria-label={`${l.e.player.name} ${l.e.market.label} game log`} className="-m-1.5 shrink-0 rounded-full p-1.5 hover:opacity-75">
      <PlayerPhoto e={l.e} size={28} />
    </Link>
  );
  /** The Edge column, or how the line has done lately when there are no projections. */
  const edgeCell = (g: LegGroup) => (free ? hitLabel(lately(g.first)) : edgeText(g.best));
  const edgeTone = (g: LegGroup) => (free ? latelyCls(g.first) : legEdgeCls(g.best));
  const edgeHelp = (g: LegGroup) => (free ? (lately(g.first).n ? `Hit in ${lately(g.first).hits} of the last ${lately(g.first).n} games` : undefined) : g.first.est ? EST_HELP : undefined);
  const hitHead = free ? "Implied" : legHitLabel, hitHelp = free ? "The chance the books' prices imply" : undefined;
  const chance = (g: LegGroup) => (free ? `${(g.p * 100).toFixed(0)}%` : hitText(g.first, g.p));
  const flip = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const autoOpen = !onPhone && families.length <= 3 && q.trim() !== ""; // a narrow search opens its ladders
  const offerSort = useSort(offers, {
    book: (o) => o.book, parlay: (o) => o.dec, ev: (o) => (est ? null : o.ev), stake: (o) => stakeOf(o.odds, o.ev, o.legs), placed: (o) => (isPlaced(offerKey(o.book)) ? 1 : 0),
  }, ["book"]);
  /** Add or remove a rung; adding one replaces any other rung of the same player + market. */
  const toggle = (id: string) => {
    if (picks.includes(id)) return setPicks(picks.filter((x) => x !== id));
    const fam = famOf(id);
    setPicks([...picks.filter((x) => famOf(x) !== fam), id]);
  };

  // the rows, shared by the page and the full-screen phone search
  const list = (
      <>
        <div className="overflow-x-auto"><table className="w-full text-[13px]">
          <thead className={cx("whitespace-nowrap text-[12px] text-dim", searching && "sr-only")}>
            <tr className="border-b border-line">
              <SortTh label="Player" {...famSort.props("player")} align="left" className="px-2 py-2 text-left @[640px]:px-4 font-semibold" />
              <SortTh label="Market" {...famSort.props("market")} align="left" className="hidden @[640px]:table-cell px-2 py-2 text-left font-semibold" />
              <SortTh label="Bet" {...famSort.props("bet")} align="left" className="hidden @[640px]:table-cell px-2 py-2 text-left font-semibold" title={free ? "The main line (or the one you picked)" : "The line with the best chance × edge (or the one you picked)"} />
              <SortTh label="Best Price" {...famSort.props("price")} align="right" className="px-2 py-2 text-right font-semibold" />
              <SortTh label={free ? "Last 10" : "Edge"} {...famSort.props("edge")} className="hidden @[640px]:table-cell pl-5 pr-2 py-2 text-center font-semibold" />
              <SortTh title={hitHelp} label={hitHead} {...famSort.props("hit")} className="hidden @[640px]:table-cell px-2 py-2 text-center font-semibold" />
              <SortTh label="Lines" {...famSort.props("lines")} className="hidden px-2 @[640px]:table-cell py-2 text-center font-semibold" />
              <SortTh label="Add" {...famSort.props("added")} align="right" className="w-12 px-2 py-2 text-right @[640px]:w-16 @[640px]:px-3 font-semibold" />
            </tr>
          </thead>
          {famSort.sorted.slice(0, limit).map((f) => {
            const l = f.first, picked = pickedIn(f), show = picked ?? f.best;
            const binary = l.e.market.binary, atd = l.e.market.key === "anytime_td";
            const single = atd && f.rows.length === 1; // Anytime TD has one line: the row itself adds it, no ladder
            const isOpen = !single && (open.has(f.id) || autoOpen);
            const sides = new Set(f.rows.map((g) => sideOf(g.first)));
            const side = sideBy[f.id] ?? (sides.has("over") ? "over" : "under"); // always opens on Overs
            const rungs = f.rows.filter((g) => atd || sideOf(g.first) === side).sort((a, b) => lineOf(a.first) - lineOf(b.first));
            const clash = !picked && players.has(l.e.player.id);
            return (
              <tbody key={f.id} className="border-t border-line/60">
                <tr onClick={() => (single ? toggle(f.rows[0].id) : flip(f.id))} aria-expanded={single ? undefined : isOpen} className={cx("cursor-pointer", isOpen ? "bg-panel-2/70" : "hover:bg-panel-2/50", picked && "bg-pos/5")}>
                  <td className="py-2.5 pl-2 @[640px]:px-4">
                    <span className="flex min-w-0 items-center gap-2" title={`${l.e.player.name} · ${l.e.player.pos ? `${l.e.player.pos} · ` : ""}${l.e.team.abbr} ${l.e.game.homeId === l.e.team.id ? "vs" : "@"} ${l.e.opp.abbr}`}>
                      <span className={cx("w-3 shrink-0 text-[11px] text-dim transition-transform", isOpen && "rotate-90")}>{single ? "" : "›"}</span>
                      {photo(show.first)}
                      <span className="ml-0.5 min-w-0 @[640px]:ml-1.5">
                        <span className="text-[13px] font-medium text-fg @[640px]:text-[14px] @[640px]:font-semibold @[640px]:text-strong">{l.e.player.name}</span>
                        {stars?.has(l.e.player.id) && <span className="ml-1.5 text-[12px] text-warn" title="On your star list">★</span>}
                        <LowMinutesTag e={l.e} className="ml-1.5" />
                        <span className="block whitespace-nowrap text-[16px] font-bold leading-snug tracking-[-0.02em] text-strong @[640px]:hidden">{phoneText(show.first)}</span>
                        <span className="block text-[12px] text-muted @[640px]:hidden">{free ? `${chance(show)} implied` : `${chance(show)} to hit`}</span>
                      </span>
                    </span>
                  </td>
                  <td className="hidden whitespace-nowrap px-2 py-2.5 text-muted @[640px]:table-cell">{atd ? "ATD" : l.e.market.label}</td>
                  <td className="hidden whitespace-nowrap px-2 py-2.5 text-[14px] font-semibold text-strong @[640px]:table-cell">{atd ? "Yes" : shortText(show.first)}</td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right"><span className="inline-flex items-center gap-1.5"><BookBadge book={show.best.book} size="xs" iconOnly /><b className="tabular-nums text-strong">{formatOdds(show.best.odds, fmt)}</b></span>
                    <span className={cx("block text-[12px] tabular-nums @[640px]:hidden", edgeTone(show))}>{edgeCell(show)}{free ? " last 10" : !show.first.est && " edge"}</span></td>
                  <td className={cx("hidden whitespace-nowrap px-2 py-2.5 text-center tabular-nums @[640px]:table-cell", edgeTone(show))} title={edgeHelp(show)}>{edgeCell(show)}</td>
                  <td className="hidden px-2 py-2.5 text-center tabular-nums text-muted @[640px]:table-cell" title={hitHelp ?? (show.first.est ? EST_HELP : undefined)}>{chance(show)}</td>
                  <td className="hidden px-2 py-2.5 text-center @[640px]:table-cell"><span className="rounded-full border border-line px-2 py-0.5 text-[11px] tabular-nums text-muted">{f.rows.length}</span></td>
                  <td className="px-2 py-2.5 text-right @[640px]:px-3">
                    <button type="button" onClick={(ev) => { ev.stopPropagation(); toggle(show.id); }} aria-pressed={!!picked} aria-label={`${picked ? "Remove" : "Add"} ${l.e.player.name} ${legText(show.first)}`}
                      title={picked ? "In your parlay: click to remove" : clash ? "Add to your parlay (this player already has a leg in it)" : "Add this bet to your parlay"}
                      className={cx("relative inline-flex h-8 w-9 before:absolute before:-inset-2 before:content-[''] items-center justify-center rounded-md border text-[14px] font-semibold", picked ? "border-pos bg-pos text-on-accent" : clash ? "border-line text-dim hover:text-fg" : "border-pos/50 text-pos hover:bg-pos/10")}>{picked ? "✓" : "+"}</button>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="bg-panel-2/40">
                    <td colSpan={8} className="px-2 pb-3 pt-1 @[640px]:px-4">
                      <div className="flex flex-col gap-2 @[640px]:ml-5">
                        {!atd && sides.size > 1 && (
                          <div className="flex gap-1.5" role="tablist" aria-label={`${l.e.player.name} ${l.e.market.label} side`}>
                            {(["over", "under"] as LegSide[]).map((sd) => (
                              <button key={sd} role="tab" aria-selected={side === sd} onClick={() => setSideBy((o) => ({ ...o, [f.id]: sd }))}
                                className={cx("h-7 rounded-md border px-3 text-[12px] font-semibold", side === sd ? "border-line-2 bg-panel-2 text-strong" : "border-line text-muted hover:text-fg")}>
                                {binary ? (sd === "over" ? "Yes" : "No") : sd === "over" ? "Overs" : "Unders"} <span className="font-normal text-dim">{f.rows.filter((g) => sideOf(g.first) === sd).length}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        <table className="w-full text-[13px]">
                          <thead className="text-[10px] text-dim">
                            <tr><th className="py-1 text-left font-semibold">Line</th><th title={hitHelp} className="py-1 text-left font-semibold">{hitHead}</th><th className="py-1 text-center font-semibold">Best Price</th><th className="hidden py-1 text-center font-semibold @[640px]:table-cell">Books</th><th className="py-1 text-center font-semibold">{free ? "Last 10" : "Edge"}</th><th className="w-12 py-1" /></tr>
                          </thead>
                          <tbody>
                            {rungs.map((g) => {
                              const on = picks.includes(g.id), main = g.first.type === "main" && !binary;
                              return (
                                <tr key={g.id} onClick={() => toggle(g.id)} className={cx("cursor-pointer border-t border-line/40", on ? "bg-pos/10" : main ? "bg-white/[0.03] hover:bg-panel-2/70" : "hover:bg-panel-2/70")}>
                                  <td className="whitespace-nowrap py-1.5 pr-2 font-semibold text-fg">
                                    {atd ? "Yes" : binary ? (sideOf(g.first) === "over" ? "Yes" : "No") : shortText(g.first)}
                                    {main && <span className="ml-1.5 text-[10px] font-normal text-dim">main</span>}
                                    {g.first.type === "alt" && mixed && <span className={cx("ml-1.5 rounded px-1 py-px text-[9px] font-bold bg-warn/15 text-warn")}>ALT</span>}
                                  </td>
                                  <td className="py-1.5 pr-2 tabular-nums text-muted">
                                    <span className="inline-flex items-center gap-2">{chance(g)}<span className="hidden h-1 w-16 overflow-hidden @[640px]:block rounded bg-line"><span className="block h-full bg-pos" style={{ width: `${Math.min(100, g.p * 100)}%` }} /></span></span>
                                  </td>
                                  <td className="whitespace-nowrap py-1.5 text-center"><span className="inline-flex items-center gap-1.5"><BookBadge book={g.best.book} size="xs" iconOnly /><b className="tabular-nums text-strong">{formatOdds(g.best.odds, fmt)}</b></span></td>
                                  <td className="hidden py-1.5 text-center tabular-nums text-dim @[640px]:table-cell">{g.byBook.size}</td>
                                  <td className={cx("py-1.5 text-center tabular-nums", edgeTone(g))} title={edgeHelp(g)}>{edgeCell(g)}</td>
                                  <td className="py-1.5 text-right">
                                    <span className={cx("inline-flex h-7 w-8 items-center justify-center rounded-md border text-[12px] font-semibold", on ? "border-pos bg-pos text-on-accent" : "border-pos/50 text-pos")}
                                      title={on ? "Remove from your parlay" : picked ? "Swap to this rung" : "Add to your parlay"}>{on ? "✓" : "+"}</span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
          {families.length === 0 && <tbody><tr><td colSpan={8} className="px-4 py-8 text-center text-muted">{searching ? "No bets match. Your games or filters may be hiding them." : "No legs match."}</td></tr></tbody>}
        </table></div>
        {families.length > limit && (
          <div className="border-t border-line px-4 py-3 text-center">
            <button onClick={() => setLimit((n) => n + PAGE)} className="rounded-lg border border-line px-4 py-1.5 text-[13px] font-semibold text-muted hover:text-fg">
              Show {Math.min(PAGE, families.length - limit)} more <span className="font-normal">· {families.length - limit} left</span>
            </button>
          </div>
        )}
      </>
  );

  return (
    <div className="@container min-w-0"><div className="grid gap-4 @[1040px]:grid-cols-[minmax(0,1fr)_408px]">
      {/* the legs to pick from */}
      <div ref={pageList} style={searching ? { minHeight: holdHeight } : undefined} className="overflow-hidden rounded-xl bg-panel">
        {/* stat buttons + count, then search: on one line only when all of it fits */}
        <div className="grid grid-cols-1 items-center gap-3 border-b border-line px-4 py-3 @[1230px]:grid-cols-[max-content_minmax(180px,1fr)]">
          <div className="flex min-w-0 flex-col gap-3 @[640px]:flex-row @[640px]:items-center">
            {mixed && (
              <div className="flex h-10 shrink-0 items-center rounded-md border border-line bg-bg/40 p-0.5 text-[12px] @[640px]:h-8" role="tablist" aria-label="Stat">
                {tabs.map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={type === k} onClick={() => { setType(k); setLimit(PAGE); }}
                    className={cx("h-full flex-auto whitespace-nowrap rounded px-1 text-[11px] font-semibold @[340px]:px-1.5 @[340px]:text-[12px] @[640px]:flex-none @[640px]:px-2", type === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>
                    {l} <span className="hidden font-normal text-dim @[640px]:inline">{typeCount[k] ?? 0}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="whitespace-nowrap text-[14px] font-semibold text-strong" title="One row per player and market. Click + to add the bet shown, or click a row to see every line and pick another.">Legs <span className="font-normal text-muted">· {families.length} markets</span></div>
          </div>
          <div className="relative sm:hidden">
            <button type="button" onClick={openSearch} className="flex h-11 w-full items-center gap-2.5 rounded-lg border border-line-2 bg-bg pl-3 pr-11 text-left text-[15px]">
              <ISearch className="h-[18px] w-[18px] shrink-0 text-muted" /><span className={cx("truncate", q ? "font-semibold text-strong" : "text-muted")}>{q || "Search player, team or market"}</span>
            </button>
            {q && <button type="button" onClick={() => search("")} aria-label="Clear search" className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted"><IX className="h-[18px] w-[18px]" /></button>}
          </div>
          <input value={q} onChange={(e) => { setOnPhone(false); search(e.target.value); }} placeholder="Search player, team or market…"
            className="hidden h-8 w-full sm:block rounded-md border border-line bg-bg px-3 text-[13px] text-fg outline-none placeholder:text-dim focus:border-pos/60" />
        </div>
        {!searching && list}
      </div>

      <PhoneSearch open={searching} label="Search legs" placeholder="Player, team or market" inputRef={searchInput} listRef={searchList} q={q} setQ={search} onDone={() => setSearching(false)} startY={back?.search ? back.listY : 0}
          picked={chosen.length}>
          {searching && <>
          {type !== "all" && (
            <button type="button" onClick={() => setType("all")} className="flex h-11 w-full items-center justify-between border-b border-line px-4 text-[13px] text-muted">
              <span>Showing <b className="text-strong">{tabs.find(([k]) => k === type)![1]}</b> bets only</span><span className="font-semibold text-strong">Show all</span>
            </button>
          )}
          {list}
          </>}
      </PhoneSearch>

      {/* your parlay */}
      <div id="your-parlay" className={cx("min-w-0 scroll-mt-32 self-start rounded-xl border border-transparent bg-panel @[1040px]:sticky @[1040px]:top-[72px]", chosen.length > 0 && "gold-chest", chosen.length > 1 && "gold-glow")}>
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <div className="text-[14px] font-semibold text-strong">Your Parlay <span className="font-normal text-muted">· {chosen.length} leg{chosen.length === 1 ? "" : "s"}</span></div>
          {picks.length > 0 && <button onClick={() => setPicks([])} className="ml-auto text-[12px] text-muted hover:text-fg">Clear</button>}
        </div>
        {chosen.length === 0 ? (
          <div className="px-4 py-8 text-center text-[13px] text-muted">Add 2 or more legs from the list to price your parlay at every book.{missing > 0 && <span className="mt-2 block text-warn">{missing} leg{missing === 1 ? "" : "s"} you picked earlier {missing === 1 ? "isn't" : "aren't"} on the board now (line moved or game started).</span>}</div>
        ) : (
          <div className="flex flex-col gap-1.5 px-4 py-3">
            {chosen.map((g) => (
              <div key={g.id} className="flex items-center gap-3.5 py-1 text-[13px]">
                {photo(g.first)}
                <span className="min-w-0 flex-1 truncate"><span className="font-semibold text-fg">{g.first.e.player.name}</span> <LowMinutesTag e={g.first.e} /> <span className="block truncate text-[12px] text-muted">{legText(g.first)}</span></span>
                <span title={hitHelp} className="tabular-nums text-muted">{chance(g)}</span>
                <button onClick={() => toggle(g.id)} className="px-1 text-dim hover:text-neg" title="Remove">×</button>
              </div>
            ))}
            {missing > 0 && <div className="text-[11px] text-warn">{missing} picked leg{missing === 1 ? " is" : "s are"} no longer on the board (line moved or game started).</div>}
            {est && !free && <div className="text-[11px] text-warn">A leg has no projection, so its chance is estimated from the odds and EV is unknown.</div>}
            {sameGame && <div className="text-[11px] text-warn">Same game: the book will reprice these legs, so the payout may be lower.</div>}
            {chosen.length !== players.size && <div className="text-[11px] text-warn">Two legs on one player are linked, so the chance to hit below is off.</div>}
          </div>
        )}
        {chosen.length >= 2 && (
          <div className="border-t border-line">
            <div className="flex items-baseline gap-3 px-4 pt-3 text-[12px] text-muted">
              <span title={hitHelp}>{free ? "Implied Chance" : "Hit"} <b className="text-[15px] tabular-nums text-strong">{est && !free ? "~" : ""}{(pAll * 100).toFixed(pAll < 0.1 ? 1 : 0)}%</b></span>
              {!free && <span>Fair <b className="tabular-nums text-fg">{formatOdds(Math.round(probToAmerican(pAll)), fmt)}</b></span>}
            </div>
            {offers.length === 0 ? (
              <div className="px-4 py-4 text-[13px] text-muted">None of your books has all of these legs. A parlay has to be placed at one book.</div>
            ) : (
              <table className="mt-2 w-full text-[13px]">
                <thead className="whitespace-nowrap text-[11px] text-dim">
                  <tr className="border-y border-line">
                    <SortTh label="Book" {...offerSort.props("book")} align="left" className="py-2 pl-2 pr-0.5 @[1040px]:pl-4 @[1040px]:pr-1.5 text-left font-semibold" />
                    <SortTh label="Parlay" {...offerSort.props("parlay")} className="px-0.5 py-2 @[1040px]:px-1.5 text-center font-semibold" />
                    {!free && <SortTh label="EV" {...offerSort.props("ev")} className="px-0.5 py-2 @[1040px]:px-1.5 text-center font-semibold" />}
                    <SortTh label="Stake" {...offerSort.props("stake")} className="px-0.5 py-2 @[1040px]:px-1.5 text-center font-semibold" />
                    <th className="px-0.5 py-2 @[1040px]:px-1.5 text-center font-semibold">Place</th>
                    <SortTh label="✓" {...offerSort.props("placed")} className="py-2 pl-0.5 pr-2 @[1040px]:pl-1.5 @[1040px]:pr-4 text-center font-semibold" title="Mark as placed" />
                  </tr>
                </thead>
                <tbody>
                  {offerSort.sorted.map((o) => {
                    const st = stakeOf(o.odds, o.ev, o.legs);
                    return (
                      <tr key={o.book} className={cx("border-t border-line/50", o === offers[0] && "bg-pos/5")}>
                        <td className="py-2 pl-2 pr-0.5 @[1040px]:pl-4 @[1040px]:pr-1.5" title={o.legs.map((l) => `${l.e.player.name} ${l.label} ${formatOdds(l.odds, fmt)}`).join("\n")}><span className="inline-flex items-center gap-1.5"><BookBadge book={o.book} size="sm" iconOnly /></span></td>
                        <td className="px-0.5 py-2 @[1040px]:px-1.5 text-center font-bold tabular-nums text-strong">{formatOdds(Math.round(o.odds), fmt)}</td>
                        {!free && <td className={cx("px-0.5 py-2 @[1040px]:px-1.5 text-center font-bold tabular-nums", est ? "text-dim!" : o.ev <= 0 ? "text-neg" : o.ev >= 0.5 ? "text-up" : "text-pos")}>{est ? "–" : formatPct(o.ev)}</td>}
                        <td className="whitespace-nowrap px-0.5 py-2 @[1040px]:px-1.5 text-center">
                          <div className="font-semibold tabular-nums text-fg">{money(st)}</div>
                          <div className="text-[10px] tabular-nums text-dim @[1040px]:text-[11px]">to win {money(Math.round(st * (o.dec - 1)))}</div>
                        </td>
                        <td className="px-0.5 py-2 @[1040px]:px-1.5 text-center"><BetLink parlay p={{ book: o.book, stake: st, link: parlayLink(o.book, o.legs.map(linkOf)) ?? undefined }} /></td>
                        <td className="py-2 pl-0.5 pr-2 @[1040px]:pl-1.5 @[1040px]:pr-4 text-center"><span className="inline-flex"><PlacedToggle k={offerKey(o.book)} /></span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <MissingBooks partial={partial} legs={chosen.map((g) => ({ id: g.id, name: g.first.e.player.name, text: phoneText(g.first) }))} />
          </div>
        )}
      </div>
    </div></div>
  );
}

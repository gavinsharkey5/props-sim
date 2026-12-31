"use client";
import { useCallback, useMemo, useState } from "react";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import type { EvalProp } from "@/lib/evaluate";
import { americanToDecimal, americanToProb, noVig, decimalToAmerican, formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import { atdStake } from "@/lib/atd";
import { capStake } from "@/lib/betLimits";
import { countBetFilters, NO_BET, passesBet, type BetFilters } from "@/lib/betFilters";
import { parlayProb } from "@/lib/sgpCorr";
import { BookBadge, GameMark, cx } from "./ui";
import { PlacedToggle } from "./edges/common";
import DataStatus from "./DataStatus";
import FitRow from "./FitRow";
import GameStrip from "./GameStrip";
import { UploadBarButton } from "./LoadProjections";
import { LowMinutesLine, LowMinutesTag } from "./LowMinutes";
import ParlayBuilder from "./ParlayBuilder";
import type { CardsChrome } from "./PlayerCards";
import { BooksButton, CheckRow, FiltersButton, NumberRow, SortRow, BetFilterRows, FiltersHead, OddsRangeRow, PlayerPhoto, PosMatchup, ROW, PickRow, FilterRow, StakeBox, StarsCheck, ToolbarTop, money, TAB_BAR, tabCls } from "./plays/common";
import { SportTitleLogo } from "./shell/nav";

/** Exchanges don't take parlays. */
const NO_PARLAY = new Set(["kalshi", "polymarket", "novig", "prophetx"]);

/** One bet that can go in a parlay: a player's Anytime TD, a main line, or one alt line (e.g. o79.5 Rush+Rec Yards). */
/** type: which list the leg came from (used by the builder, which mixes main lines, alt lines and Anytime TDs). */
export interface Leg { e: EvalProp; label: string; book: string; odds: number; p: number; edge: number; type?: LegType; side?: "over" | "under"; line?: number; long?: boolean /* outside your filters, shown only as a rung in its ladder */; isMain?: boolean /* at the market's main line, always listed under Overs in the builder */; est?: boolean /* no projection: p is the books' own chance and the edge is unknown */ }
export type LegType = "main" | "alt" | "atd";
/** p = chance every leg hits (same-game legs allow for how they move together); pInd = the same legs treated as independent. */
export interface Parlay { key: string; book: string; legs: Leg[]; p: number; pInd: number; dec: number; odds: number; ev: number; sameGame: boolean }
export type ParlaySort = "balanced" | "ev" | "likely";
export type LegCount = 2 | 3 | 4;
export interface ParlayPrefs { legs: LegCount; sort: ParlaySort; minHit: number; minEv: number; minLegHit: number; sameGame: boolean; maxPerPlayer: number; starsOnly?: boolean; stakeU?: number; build?: boolean; picks?: string[]; playsOnly?: boolean; anyEdge?: boolean /* include legs without an edge (any line you like) */ }
export const DEFAULT_PARLAY: ParlayPrefs = { legs: 2, sort: "balanced", minHit: 8, minEv: 15, minLegHit: 15, sameGame: false, maxPerPlayer: 3 };
export const DEFAULT_LADDER_PARLAY: ParlayPrefs = { legs: 2, sort: "balanced", minHit: 15, minEv: 15, minLegHit: 25, sameGame: false, maxPerPlayer: 3 };
/** default "Parlay hit" floor for each leg count */
const HIT_FLOOR: Record<ParlayKind, Record<LegCount, number>> = { atd: { 2: 8, 3: 3, 4: 1 }, ladder: { 2: 15, 3: 6, 4: 2.5 }, main: { 2: 15, 3: 6, 4: 2.5 } };
export type ParlayKind = "atd" | "ladder" | "main";
const PREFS = { atd: "pvParlay", main: "pvMainParlay", ladder: "pvLadParlay" } as const;
/** Where the Parlays legs come from. Plays is now a switch on Main Lines, and there are no NBA touchdowns. */
export const parlayKind = (source: ParlayKind | "plays" | undefined, sport: string): ParlayKind => (!source || source === "plays" || (source === "atd" && sport === "NBA") ? "main" : source);
/** The Build tab is open on Parlays. */
export const parlayBuildOpen = (grid: { [K in (typeof PREFS)[ParlayKind]]?: Partial<ParlayPrefs> } & { parlaySource?: ParlayKind | "plays" }, sport: string): boolean => !!grid[PREFS[parlayKind(grid.parlaySource, sport)]]?.build;
const SORTS: [ParlaySort, string][] = [["balanced", "Balanced"], ["ev", "Best EV"], ["likely", "Most Likely"]];

/** "o9.5 KICK PTS" with the full market name: "o9.5 Kicking Points". */
export function legText(l: Leg): string {
  const m = l.e.market.binary ? null : /^([ou])([\d.]+)/.exec(l.label);
  return m ? `${m[1]}${m[2]} ${l.e.market.label}` : l.label.replace("Anytime TD", "ATD");
}

const POOL: Record<LegCount, number> = { 2: 80, 3: 40, 4: 24 }; // legs per book considered (best chance x edge first)

/** Main-line legs: each prop's main line (and books posting a different main line) at every book, both sides. */
export function mainLegs(evals: EvalProp[]): Leg[] {
  const out: Leg[] = [];
  for (const e of evals) {
    if (e.prop.alt || e.market.model.type === "multiDouble") continue;
    for (const b of e.books) {
      for (const over of [true, false]) {
        const odds = over ? b.over : b.under, p = over ? b.pOver : b.pUnder, edge = over ? b.edgeOver : b.edgeUnder;
        if (odds == null || p == null || edge == null) continue; // edge is checked by the filters ("Legs without an edge" lets any through)
        const label = e.market.binary ? `${e.market.label} ${over ? "Yes" : "No"}` : `${over ? "o" : "u"}${b.line} ${e.market.short}`;
        out.push({ e, label, book: b.book, odds, p, edge });
      }
    }
  }
  return out;
}

/** Names the books list in player markets that aren't players. */
const NOT_A_PLAYER = /D\/ST$|^no (touchdown|td|scorer)/i;

/**
 * Lines we have no fair price for (no projection for that player or stat), so the builder can still list every player with odds.
 * The chance to hit comes from the books: the average with the vig taken out where a book posts both sides, else the average of the
 * one-sided prices (a little high, since the vig is still in them).
 */
export function unpricedLegs(evals: EvalProp[], usable: (b: EvalProp["books"][number], side: "over" | "under") => boolean, mainLine: Map<string, number>): Leg[] {
  type Px = { e: EvalProp; b: EvalProp["books"][number] };
  const lines = new Map<string, Px[]>();
  for (const e of evals) {
    if (e.market.model.type === "multiDouble" || NOT_A_PLAYER.test(e.player.name)) continue;
    for (const b of e.books) {
      if (b.pOver != null) continue; // priced: already in the list
      const k = `${e.player.id}|${e.market.key}|${b.line}`;
      const l = lines.get(k);
      if (l) l.push({ e, b }); else lines.set(k, [{ e, b }]);
    }
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);
  const out: Leg[] = [];
  for (const pxs of lines.values()) {
    const fair = avg(pxs.flatMap(({ b }) => (b.over != null && b.under != null ? [noVig(b.over, b.under)[0]] : [])));
    for (const side of ["over", "under"] as const) {
      const p = fair != null ? (side === "over" ? fair : 1 - fair) : avg(pxs.flatMap(({ b }) => (b[side] != null ? [americanToProb(b[side])] : [])));
      if (p == null) continue;
      for (const { e, b } of pxs) {
        const odds = b[side], m = e.market, atd = m.key === "anytime_td";
        if (odds == null || !usable(b, side) || (atd && (side === "under" || e.player.sport === "NBA"))) continue;
        out.push({
          e, book: b.book, odds, p, edge: 0, est: true, side, line: b.line,
          label: atd ? "Anytime TD" : m.binary ? `${m.label} ${side === "over" ? "Yes" : "No"}` : `${side === "over" ? "o" : "u"}${b.line} ${m.short}`,
          isMain: b.line === (mainLine.get(`${e.player.id}|${m.key}`) ?? (e.prop.alt ? null : e.line)),
          type: atd ? "atd" : m.binary || !e.prop.alt || b.line === mainLine.get(`${e.player.id}|${m.key}`) ? "main" : "alt",
        });
      }
    }
  }
  return out;
}

/** Anytime TD legs: every book's Yes price. */
export function atdLegs(evals: EvalProp[]): Leg[] {
  const out: Leg[] = [];
  for (const e of evals) {
    if (e.market.key !== "anytime_td") continue;
    for (const b of e.books)
      if (b.over != null && b.pOver != null && b.edgeOver != null) out.push({ e, label: "Anytime TD", book: b.book, odds: b.over, p: b.pOver, edge: b.edgeOver });
  }
  return out;
}

/**
 * Every 2-, 3- or 4-leg parlay at one book (a parlay has to be placed at a single book), one leg per player.
 * Chance all hit = product of each leg's chance, except legs in the same game, which use how those stats move together
 * (see lib/sgpCorr). Payout = product of decimal odds.
 */
/** An over or a Yes, not an under or a No. */
const isOver = (l: Leg) => (l.side ? l.side === "over" : !/^u[\d.]| No$/.test(l.label));

/** A leg can go in a parlay: one of your books, not an exchange, positive edge, and passes Leg hit and the ★ filter (your stars, overs only). */
/** Legs that pass the bet filters. Every book's price on one line gets the same answer, so each line is checked once. */
export function filterLegs(legs: Leg[], f: BetFilters): Leg[] {
  const seen = new Map<string, boolean>();
  return legs.filter((l) => {
    const side = isOver(l) ? "over" : "under", line = l.line ?? +(/^[ou]([\d.]+)/.exec(l.label)?.[1] ?? l.e.line);
    const k = `${l.e.prop.id}|${side}|${line}`;
    const ok = seen.get(k) ?? passesBet(l.e, side, line, f);
    seen.set(k, ok);
    return ok;
  });
}

export const legOk = (l: Leg, books: string[], pr: ParlayPrefs, stars?: Set<string>, anyEdge = false) =>
  books.includes(l.book) && !NO_PARLAY.has(l.book) && (anyEdge || l.edge > 0) && l.p * 100 >= pr.minLegHit && !(pr.starsOnly && stars && !(stars.has(l.e.player.id) && isOver(l)));

const YARDS = new Set(["pass_yds", "rush_yds", "rec_yds"]);
/** The builder's legs: everything that passes your filters, plus the main-line over (even without an edge, so a player can always open on Overs) and the rest of the yardage overs so those ladders go all the way up. */
export function builderLegs(from: Leg[], books: string[], pr: ParlayPrefs, stars?: Set<string>, anyEdge = false): Leg[] {
  const fam = (l: Leg) => `${l.e.player.id}|${l.e.market.key}`;
  const out: Leg[] = [], long: Leg[] = [], shown = new Set<string>();
  for (const l of from) {
    if (legOk(l, books, pr, stars, anyEdge)) { out.push(l); shown.add(fam(l)); }
    else if (l.isMain && l.side === "over" && books.includes(l.book) && !NO_PARLAY.has(l.book)) long.push({ ...l, long: true });
    else if (l.side === "over" && YARDS.has(l.e.market.key) && legOk(l, books, { ...pr, minLegHit: 0 }, stars, anyEdge)) long.push({ ...l, long: true });
  }
  return [...out, ...long.filter((l) => shown.has(fam(l)))];
}

/**
 * Lines a name search finds that the list leaves out: players hidden by the star or game filter, and markets with no edge.
 * The minimum hit chance only gives way for a market that would otherwise be missing. Your books and odds range still apply.
 */
export function hiddenLegs(found: Leg[], shown: Leg[], books: string[], pr: ParlayPrefs): Leg[] {
  const fam = (l: Leg) => `${l.e.player.id}|${l.e.market.key}`;
  const without = (ls: Leg[], have: Leg[]) => { const ids = new Set(have.map(fam)); return ls.filter((l) => !ids.has(fam(l))); };
  const rest = without(found, shown), open = { ...pr, starsOnly: false };
  const likely = builderLegs(rest, books, open, undefined, true);
  return [...likely, ...builderLegs(without(rest, likely), books, { ...open, minLegHit: 0 }, undefined, true)];
}

export function combineParlays(pool: Leg[], books: string[], pr: ParlayPrefs, stars?: Set<string>): Parlay[] {
  const byBook = new Map<string, Leg[]>();
  for (const l of pool) {
    if (!legOk(l, books, pr, stars, !!pr.anyEdge)) continue;
    const list = byBook.get(l.book) ?? [];
    const dup = list.find((x) => x.e.player.id === l.e.player.id && x.label === l.label);
    if (dup) { if (l.odds > dup.odds) Object.assign(dup, l); continue; }
    list.push({ ...l });
    byBook.set(l.book, list);
  }
  const out: Parlay[] = [];
  const minHit = pr.minHit / 100, minEv = pr.minEv / 100;
  const slack = pr.sameGame ? 0.5 : 1; // same-game legs can hit together more often than the product, so prune more loosely
  for (const [book, all] of byBook) {
    const legs = [...all].sort((a, b) => b.p * b.edge - a.p * a.edge).slice(0, POOL[pr.legs]);
    const pick: Leg[] = [];
    const walk = (from: number, p: number) => {
      if (pick.length === pr.legs) {
        const sameGame = new Set(pick.map((l) => l.e.game.id)).size < pick.length;
        const pj = sameGame ? parlayProb(pick) : p;
        if (pj < minHit) return;
        const dec = pick.reduce((a, l) => a * americanToDecimal(l.odds), 1);
        const ev = pj * dec - 1;
        if (ev >= minEv) out.push({ key: `${book}|${pick.map((l) => `${l.e.player.id}:${l.label}`).sort().join("+")}`, book, legs: [...pick], p: pj, pInd: p, dec, odds: decimalToAmerican(dec), ev, sameGame });
        return;
      }
      for (let i = from; i < legs.length; i++) {
        const l = legs[i];
        if (p * l.p < minHit * slack) continue; // chance only falls as legs are added
        if (pick.some((x) => x.e.player.id === l.e.player.id)) continue;
        if (!pr.sameGame && pick.some((x) => x.e.game.id === l.e.game.id)) continue;
        pick.push(l); walk(i + 1, p * l.p); pick.pop();
      }
    };
    walk(0, 1);
  }
  // the same legs at several books: keep the best-paying book
  const best = new Map<string, Parlay>();
  for (const x of out) {
    const k = x.key.slice(x.key.indexOf("|") + 1);
    const cur = best.get(k);
    if (!cur || x.ev > cur.ev) best.set(k, x);
  }
  const score = (x: Parlay) => (pr.sort === "ev" ? x.ev : pr.sort === "likely" ? x.p : x.ev * x.p);
  return [...best.values()].sort((a, b) => score(b) - score(a) || b.ev - a.ev);
}

/** Anytime TD parlays (kept for tests). */
export const buildParlays = (evals: EvalProp[], books: string[], pr: ParlayPrefs) => combineParlays(atdLegs(evals), books, pr);

/** A button inside More Filters that lifts the limit above it. */
const MORE = "h-9 w-full rounded-lg border border-line text-[13px] font-semibold text-fg hover:bg-panel-2";

export default function ParlayBoard({ kind, sources, chrome, pool: givenPool, books, fmt, stars: listStars, playsPool: givenPlays, playsHelp, buildFrom: givenBuild, priceFrom, findLegs, buildStars }: {
  kind: ParlayKind; sources: [ParlayKind, string, string][] /* where legs come from: key, tab name, help */; chrome: CardsChrome; pool: Leg[]; books: string[]; fmt: OddsFormat; stars?: Set<string>;
  buildStars?: Set<string> /* star list for Build mode, on every tab */; playsPool?: Leg[]; playsHelp?: string; buildFrom?: Leg[] /* Build mode: main, alt and ATD legs together */; priceFrom?: Leg[] /* your picked legs at every book, whatever the filters */;
  findLegs?: (name: string) => Leg[] /* every line for the players a name matches, in any game */;
}) {
  const setGrid = useApp((st) => st.setGrid);
  const key = PREFS[kind];
  const grid = useApp((st) => st.grid);
  const saved = grid[key];
  const prefs: ParlayPrefs = { ...(kind === "atd" ? DEFAULT_PARLAY : DEFAULT_LADDER_PARLAY), starsOnly: !!listStars?.size, ...(saved ?? {}) }; // your stars by default
  /** No projections: suggested parlays need an edge, so the page is just the builder, with every player and line. */
  const free = !chrome.priced;
  const pr: ParlayPrefs = free ? { ...prefs, build: true, anyEdge: true, minLegHit: 0, starsOnly: !!grid.freeStars } : prefs;
  // the ★ filter is offered on every tab with a star list; it starts off for ATD suggestions
  const stars = pr.build && givenBuild ? buildStars ?? listStars : listStars ?? buildStars;
  const set = (patch: Partial<ParlayPrefs>) => setGrid({ [key]: { ...prefs, ...patch } });
  const sport = useApp((st) => st.sport);
  const pricedAt = useData((st) => st.odds[sport]?.updatedAt);
  const unit = useApp((st) => st.settings.flatStakes?.[sport] ?? 20);
  const limits = useApp((st) => st.settings.betLimits);
  const stakeU = pr.stakeU ?? 0.5; // parlays default to half a unit
  /** Suggested stake: ATD parlays follow the ATD stake table; main and ladder parlays are a set number of units. Never above your limit at the book. */
  const stakeOf = (x: Parlay) => capStake(kind === "atd" ? atdStake(x.odds, x.ev) : Math.round(unit * stakeU * 100) / 100, limits, sport, x.book).amt;
  const build = !!pr.build;
  /** The bet filters shared with Plays, Player Cards and Ladders. Alt Lines and ATD are all overs, so Bet Side is left out there. */
  const overs = !build && kind !== "main";
  const bet = grid.pvBet ?? NO_BET;
  const nBet = countBetFilters(bet, sport, overs);
  const [allPool, playsPool, buildFrom] = useMemo(() => {
    const only = (ls: Leg[]) => (nBet ? filterLegs(ls, overs ? { ...bet, side: undefined } : bet) : ls);
    return [only(givenPool), givenPlays && only(givenPlays), givenBuild && only(givenBuild)];
  }, [givenPool, givenPlays, givenBuild, bet, nBet, overs]);
  /** The ATD-only labels and stake: not in Build mode, where main, alt and ATD legs are mixed. */
  const atdUi = kind === "atd" && !(build && buildFrom);
  const playsOnly = !!(pr.playsOnly && playsPool); // main lines: only legs that clear your Plays edge floor
  const pool = playsOnly ? playsPool! : allPool;
  /** One game selected: every parlay is a same-game parlay, so same-game legs are always allowed. */
  const oneGame = useMemo(() => {
    const ids = new Set(pool.map((l) => l.e.game.id));
    if (ids.size !== 1) return null;
    const g = pool[0].e;
    const home = g.game.homeId === g.team.id;
    return { away: home ? g.opp : g.team, home: home ? g.team : g.opp };
  }, [pool]);
  const sameGame = pr.sameGame || !!oneGame;
  const correlated = sport !== "NBA";
  const list = useMemo(() => (build ? [] : combineParlays(pool, books, { ...pr, sameGame }, stars)), // eslint-disable-next-line react-hooks/exhaustive-deps
    [build, pool, books, stars, pr.legs, pr.sort, pr.minHit, pr.minEv, pr.minLegHit, sameGame, pr.starsOnly, pr.anyEdge]);
  /** Build with "Allow Legs without an Edge": every player with a line. Turning it on unchecks ★, which can be checked again. */
  const everyone = build && !!pr.anyEdge;
  const parlayBooks = useMemo(() => books.filter((b) => !NO_PARLAY.has(b)), [books]);
  const buildPool = useMemo(() => (build ? builderLegs(buildFrom ?? pool, books, pr, stars, everyone) : []), // eslint-disable-next-line react-hooks/exhaustive-deps
    [build, buildFrom, pool, books, stars, pr.minLegHit, pr.starsOnly, pr.anyEdge]);
  const findHidden = useCallback((name: string) => (findLegs ? hiddenLegs(findLegs(name), buildPool, books, pr) : []), // eslint-disable-next-line react-hooks/exhaustive-deps
    [findLegs, buildPool, books, pr.minLegHit]);
  const shownIds = useMemo(() => new Set(buildPool.map((l) => `${l.e.player.id}|${l.label}`)), [buildPool]);
  /** Lines left out only by the minimum hit chance, so nobody goes missing without a word. */
  const lowHit = useMemo(() => (everyone ? new Set((buildFrom ?? pool).filter((l) => l.p * 100 < pr.minLegHit && legOk(l, books, { ...pr, minLegHit: 0 }, stars, true)).map((l) => `${l.e.player.id}|${l.label}`).filter((id) => !shownIds.has(id))).size : 0), // eslint-disable-next-line react-hooks/exhaustive-deps
    [everyone, buildFrom, pool, books, stars, pr.minLegHit, pr.starsOnly, shownIds]);
  // your built parlay is shared by every Legs from tab
  const buildPicks = useApp((st) => st.grid.pvBuildPicks) ?? [];
  const counts: LegCount[] = kind === "atd" ? [2, 3] : [2, 3, 4];
  // spread the list out: each player shows up in at most N parlays (0 = no limit)
  const PAGE = 60;
  const [limit, setLimit] = useState(PAGE);
  const listKey = `${kind}|${list.length}|${pr.maxPerPlayer}`;
  const [seenKey, setSeenKey] = useState(listKey);
  if (seenKey !== listKey) { setSeenKey(listKey); setLimit(PAGE); } // back to the first page when the list changes
  // every parlay that passes Max per player, then the first `limit` of them are shown
  const allowed = useMemo(() => {
    if (!pr.maxPerPlayer) return list;
    const uses = new Map<string, number>(), out: Parlay[] = [];
    for (const x of list) {
      if (x.legs.some((l) => (uses.get(l.e.player.id) ?? 0) >= pr.maxPerPlayer)) continue;
      for (const l of x.legs) uses.set(l.e.player.id, (uses.get(l.e.player.id) ?? 0) + 1);
      out.push(x);
    }
    return out;
  }, [list, pr.maxPerPlayer]);
  const page = allowed.slice(0, limit);
  const capped = list.length - allowed.length; // held back by Max per player
  /** A built parlay of only Anytime TDs follows the ATD stake table; anything else is the set number of units. */
  const stakeFor = (book: string, odds: number, ev: number, legs?: Leg[]) => capStake((free ? false : legs ? legs.every((l) => l.e.market.key === "anytime_td") : kind === "atd") ? atdStake(odds, ev) : Math.round(unit * stakeU * 100) / 100, limits, sport, book).amt;
  const defaults = kind === "atd" ? DEFAULT_PARLAY : DEFAULT_LADDER_PARLAY;
  const reset = () => { setGrid({ pvMinOdds: null, pvMaxOdds: null, phase: "pregame", pvBet: {} }); set({ playsOnly: false, minLegHit: defaults.minLegHit, minHit: HIT_FLOOR[kind][pr.legs], minEv: defaults.minEv, maxPerPlayer: defaults.maxPerPlayer, sameGame: false }); };
  const minOdds = grid.pvMinOdds ?? null, maxOdds = grid.pvMaxOdds ?? null;
  const nFilters = chrome.filterCount + nBet + [
    !free && pr.minLegHit !== defaults.minLegHit, minOdds != null || maxOdds != null,
    ...(build ? [] : [pr.minHit !== HIT_FLOOR[kind][pr.legs], pr.minEv !== defaults.minEv, pr.maxPerPlayer !== defaults.maxPerPlayer, pr.sameGame, playsOnly]),
  ].filter(Boolean).length;
  const stakeEach = Math.round(unit * stakeU * 100) / 100, stakeHelp = `Units to bet on each parlay. 1 unit is ${money(unit)}.`;
  const pct = (x: number) => (x * 100).toFixed(x < 0.1 ? 1 : 0);

  return (
    <div className="@container mx-auto -mt-1 max-w-[1400px] pb-6">
      <FitRow className="items-end justify-between gap-x-2 gap-y-2 sm:flex-wrap sm:gap-x-6">
        <div className="max-sm:shrink-0">
          <h1 className={cx("max-sm:whitespace-nowrap text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]", !build && "max-sm:sr-only")}><SportTitleLogo sport={sport} /> {build ? "Build a Parlay" : `${allowed.length.toLocaleString("en-US")} ${allowed.length === 1 ? "Parlay" : "Parlays"}`}</h1>
        </div>
        <div className="max-sm:hidden"><DataStatus sport={sport} stacked /></div>
      </FitRow>

      <div className={build ? "mt-5" : "sm:mt-5"}><GameStrip slate={chrome.slate} bare phoneStatus /></div>
      {chrome.notice && <div className="mt-4">{chrome.notice}</div>}
      <LowMinutesLine slate={chrome.slate} listed={build ? buildPool.map((l) => l.e) : list.flatMap((x) => x.legs.map((l) => l.e))} />

      {!free && <div className="mt-3 sm:mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <FitRow className="max-sm:w-full sm:contents"><div role="tablist" aria-label="Parlay legs from" className={cx("flex", TAB_BAR)}>
          {sources.map(([k, l, help]) => (
            <button key={k} role="tab" aria-selected={!build && kind === k} title={help} onClick={() => setGrid({ parlaySource: k, [PREFS[k]]: { ...(grid[PREFS[k]] ?? {}), build: false } })} className={tabCls(!build && kind === k)}>{l}</button>
          ))}
          <button role="tab" aria-selected={build} title="Pick your own legs and price them at every book" onClick={() => { chrome.clearSearch(); set({ build: true }); }} className={tabCls(build)}>Build</button>
        </div></FitRow>
        {!build && <FitRow className="items-center gap-x-3 max-sm:w-full sm:contents">
          <div role="radiogroup" aria-label="Legs per parlay" className={cx("flex items-center text-[13px] text-muted", TAB_BAR)}>
            <span className="ml-2 mr-1">Legs</span>
            {counts.map((n) => <button key={n} role="radio" aria-checked={pr.legs === n} onClick={() => set({ legs: n, minHit: HIT_FLOOR[kind][n] })} className={cx("h-8 w-9 rounded-lg text-[14px] font-semibold", pr.legs === n ? "bg-line-2 text-strong" : "text-muted hover:bg-panel-2 hover:text-fg")}>{n}</button>)}
          </div>
        </FitRow>}
      </div>}

      <div className={cx("bar-parlays bar-grow mt-2 flex flex-wrap items-center gap-1.5 sm:gap-2", free ? "sm:mt-5" : "sm:mt-3")}>
        {!build && <ToolbarTop tools={chrome.tools}>{chrome.search}</ToolbarTop>}
        <PickRow>
          {build && <ToolbarTop tools={chrome.tools} />}
          {chrome.phoneMarket}
          <BooksButton />
          <UploadBarButton className="sm:hidden" short="hidden" />
        </PickRow>
        {!atdUi && <StakeBox value={stakeU} each={money(stakeEach)} info={stakeHelp} onChange={(v) => set({ stakeU: v })} />}
        <FilterRow>
        <FiltersButton wide count={nFilters}>
          <FiltersHead count={nFilters} onReset={reset} />
          {!build && <SortRow value={pr.sort} options={SORTS} onChange={(k) => set({ sort: k })} />}
          <BetFilterRows sport={sport} ladders={overs} value={bet} onChange={(v) => setGrid({ pvBet: v })} />
          <OddsRangeRow label="Leg Odds Range" min={minOdds} max={maxOdds} onChange={(a, b) => setGrid({ pvMinOdds: a, pvMaxOdds: b })} />
          {chrome.filters}
          {!free && <NumberRow label={atdUi ? "Minimum Chance to Score" : "Minimum Leg Hit Chance"} info={atdUi ? "Hides players less likely to score than this." : "Hides legs less likely to hit than this."} unit="%" step={5} value={pr.minLegHit} onChange={(v) => set({ minLegHit: Math.max(0, v) })} />}
          {lowHit > 0 && <button onClick={() => set({ minLegHit: 0 })} title={`Their chance to hit is under your ${pr.minLegHit}% minimum. Click to remove that minimum.`} className={MORE}>Show {lowHit.toLocaleString("en-US")} Long Shots</button>}
          {!build && <NumberRow label="Minimum Parlay Hit Chance" unit="%" step={1} value={pr.minHit} info="Hides parlays less likely to hit than this." onChange={(v) => set({ minHit: Math.max(0, v) })} />}
          {!build && <NumberRow label="Minimum EV" unit="%" step={5} value={pr.minEv} info="Expected profit, as a percent of your bet." onChange={(v) => set({ minEv: Math.max(0, v) })} />}
          {!build && <NumberRow label="Most Parlays per Player" unit="" step={1} value={pr.maxPerPlayer} info="How many parlays one player can be in. 0 means no limit." onChange={(v) => set({ maxPerPlayer: Math.max(0, v) })} />}
          {!build && capped > 0 && <button onClick={() => set({ maxPerPlayer: 0 })} title={`Each player is in at most ${pr.maxPerPlayer} parlays. Click to remove that limit.`} className={MORE}>Show {capped.toLocaleString("en-US")} More with Repeat Players</button>}
          {playsPool && !build && <CheckRow label="Only Legs on Your Plays List" on={playsOnly} info={playsHelp} onChange={(v) => set({ playsOnly: v })} />}
          {!build && !oneGame && <CheckRow label="Allow Same-Game Legs" on={pr.sameGame} info="Allows two legs from one game. The payout may be lower." onChange={(v) => set({ sameGame: v })} />}
          {atdUi ? <div className={ROW}>Stake <span className="text-fg">From your ATD table</span></div>
            : <div className="max-sm:hidden"><NumberRow label={`Stake Each (${money(stakeEach)})`} unit="u" step={0.25} value={stakeU} info={stakeHelp} onChange={(v) => set({ stakeU: Math.max(0, v) })} /></div>}
        </FiltersButton>
        {!free && <label title={build ? "List every player with a line, not just your stars or lines with an edge" : "The parlay still has to clear your hit chance and EV minimums"} className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-0.5 text-[13px] font-semibold text-muted hover:text-fg sm:gap-2 sm:px-2.5">
          <input type="checkbox" aria-label="Allow Legs without an Edge" checked={!!pr.anyEdge} onChange={(ev) => set({ anyEdge: ev.target.checked, ...(build && ev.target.checked ? { starsOnly: false } : {}) })} className="h-4 w-4 accent-[var(--color-fg)]" />
          <span className="bar-x2"><span className="bar-x1">Allow </span>Legs without an Edge</span><span className="bar-only2">No Edge</span>
        </label>}
        {stars && <StarsCheck on={!!pr.starsOnly} onChange={(v) => (free ? setGrid({ freeStars: v }) : set({ starsOnly: v }))} />}
        <UploadBarButton className={cx("max-sm:hidden", build && "bar-up ml-auto")} short="@max-[1059px]:hidden" />
        </FilterRow>
      </div>

      <div className="mt-2 sm:mt-4">
        {build ? (
          <ParlayBuilder tools={chrome.tools} free={free} pool={buildPool} findHidden={findHidden} priceFrom={priceFrom ?? buildFrom ?? pool} books={parlayBooks} picks={buildFrom ? buildPicks : pr.picks ?? []} setPicks={(ids) => (buildFrom ? setGrid({ pvBuildPicks: ids }) : set({ picks: ids }))} fmt={fmt} stakeOf={stakeFor} stars={stars}
            legHitLabel={buildFrom ? "Hit" : kind === "atd" ? "Score" : "Leg hit"} mixed={!!buildFrom} pricedAt={pricedAt} />
        ) : (<>
          {oneGame && (
            <p className="mb-3 rounded-xl bg-warn/10 px-4 py-3 text-[13px] text-muted">
              <b className="text-warn">Same-game parlays · <GameMark {...oneGame} />.</b> Books adjust for legs that move together, so the real payout is usually lower than shown. {correlated ? "Our hit chance allows for how these legs move together (from 2025–26 NFL box scores)." : "Our hit chance treats the legs as independent."} Check the book&apos;s price before you bet.
            </p>
          )}
          {page.length === 0 ? (
            <div className="rounded-xl bg-panel px-6 py-10 text-center text-sm text-muted">No parlays clear these filters. Try 2 legs, or lower the hit chance or EV in Filters.{bet.side === "under" && pr.starsOnly ? " Your stars only list overs, so uncheck the star for unders." : ""}{nFilters > 0 && <> <button onClick={reset} className="font-semibold text-fg underline">Reset Filters</button></>}</div>
          ) : (
            <><ParlayHead /><ul>{page.map((x) => <ParlayRow key={x.key} x={x} fmt={fmt} stake={stakeOf(x)} stars={stars} warn={x.sameGame && !oneGame} pct={pct} />)}</ul></>
          )}
          {allowed.length > page.length && (
            <button onClick={() => setLimit((n) => n + PAGE)} className="mt-3 h-10 w-full rounded-lg bg-panel text-[13px] font-semibold text-fg hover:bg-panel-2">Show {Math.min(PAGE, allowed.length - page.length)} more <span className="font-normal text-muted">of {(allowed.length - page.length).toLocaleString("en-US")}</span></button>
          )}
          <p className="mt-5 text-[12px] leading-relaxed text-dim">
            Each parlay is priced at the one book that pays most for all its legs, with one leg per player. Payout is the legs&apos; odds multiplied. Chance to hit is each leg&apos;s chance multiplied, except same-game legs, which allow for how those stats move together (NFL and CFB). Exchanges are left out because they don&apos;t take parlays.
          </p>
        </>)}
      </div>
    </div>
  );
}

/** Column widths shared by the headings and the rows on wide screens. Everything after the player is centered, and the widths leave about the same space between columns. */
const COLS = "@[1040px]:grid @[1040px]:grid-cols-[minmax(0,1fr)_72px_164px_80px_72px_42px] @[1040px]:gap-x-5 @[1160px]:grid-cols-[minmax(0,1fr)_84px_178px_96px_88px_42px] @[1300px]:grid-cols-[minmax(0,1fr)_96px_190px_110px_100px_44px]";
const LEG = "@[1040px]:grid @[1040px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @[1040px]:gap-x-3 @[1160px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]";
const LEG_PRICE = "w-12 shrink-0 @[1040px]:text-center @[1160px]:w-16 @[1300px]:w-20";
const LEG_HIT = "w-9 shrink-0 @[1040px]:text-center @[1160px]:w-14 @[1300px]:w-[72px]";

function ParlayHead() {
  return (
    <div className={cx("hidden pb-2 text-[12.5px] text-dim", COLS)}>
      <div className="flex gap-3.5"><span className="w-[34px] shrink-0" /><div className={cx("min-w-0 flex-1", LEG)}><span>Player</span><span className="text-center">Bet</span></div><span className={LEG_PRICE}>Price</span><span className={LEG_HIT}>Hit</span></div>
      <span className="text-center">EV</span><span className="text-center">Parlay</span><span className="text-center">Chance</span><span className="text-center">Stake</span><span className="text-center" title="Mark the parlays you have bet">Placed</span>
    </div>
  );
}

/** One suggested parlay: its legs, then EV, price and book, chance to hit, stake and the placed mark. */
function ParlayRow({ x, fmt, stake, stars, warn, pct }: { x: Parlay; fmt: OddsFormat; stake: number; stars?: Set<string>; warn: boolean; pct: (p: number) => string }) {
  return (
    <li className={cx("flex flex-col gap-3 border-t border-line py-3 tabular-nums @[1040px]:items-center", COLS)}>
      <div className="flex min-w-0 flex-col gap-2">
        {x.legs.map((l) => (
          <div key={l.e.player.id} className="flex items-center gap-3.5">
            <PlayerPhoto e={l.e} size={30} />
            <div className={cx("min-w-0 flex-1 @[1040px]:items-baseline", LEG)}>
              <FitRow className="min-w-0 items-baseline gap-2">
                <span className="shrink-0 whitespace-nowrap text-[15px] sm:max-w-full sm:truncate font-semibold text-strong">{l.e.player.name}{stars?.has(l.e.player.id) && <span className="text-warn" title="On your star list"> ★</span>}</span>
                <span className="min-w-0 max-sm:shrink-0 sm:truncate text-[12.5px] text-dim @[1040px]:hidden @[1160px]:inline"><PosMatchup e={l.e} size={16} /></span>
                <LowMinutesTag e={l.e} className="self-center @max-[1040px]:hidden" />
              </FitRow>
              <div className="text-[14px] font-medium leading-snug text-fg @[1040px]:truncate @[1040px]:text-center">{legText(l)}<LowMinutesTag e={l.e} className="ml-2 @[1040px]:hidden" /></div>
            </div>
            <span className={cx("text-right text-[14px] font-semibold text-fg", LEG_PRICE)}>{formatOdds(l.odds, fmt)}</span>
            <span className={cx("text-right text-[13px] text-muted", LEG_HIT)} title="This leg's chance to hit">{(l.p * 100).toFixed(0)}%</span>
          </div>
        ))}
        {warn && <span className="text-[12px] text-warn">Same game: the book will reprice this</span>}
      </div>
      <FitRow className="items-center justify-between gap-3 max-sm:whitespace-nowrap @[1040px]:contents">
        <span className="text-[17px] font-bold text-pos @[1040px]:text-center" title="Expected profit per $1 staked">{formatPct(x.ev, 1)}</span>
        <span className="flex items-center gap-1.5 text-[16px] font-bold text-strong @[1040px]:mx-auto @[1040px]:w-[160px]"><span className="@[1040px]:w-[50px] @[1040px]:text-right">{formatOdds(Math.round(x.odds), fmt)}</span><BookBadge book={x.book} size="sm" className="text-[12.5px]! text-fg [&>span:last-child]:hidden @[1040px]:[&>span:last-child]:inline" /></span>
        <span className="text-[13.5px] text-fg @[1040px]:text-center" title={Math.abs(x.p - x.pInd) >= 0.005 ? `${(x.pInd * 100).toFixed(1)}% if the legs were independent` : "Chance every leg hits"}>{pct(x.p)}% to hit<span className="block text-[12px] text-dim">fair {formatOdds(Math.round(probToAmerican(x.p)), fmt)}</span></span>
        <span className="text-right text-[14px] font-semibold text-fg @[1040px]:text-center">{money(stake)}<span className="block text-[12px] font-normal text-dim">wins {money(Math.round(stake * (x.dec - 1)))}</span></span>
        <span className="flex justify-center"><PlacedToggle k={`parlay|${x.key}`} /></span>
      </FitRow>
    </li>
  );
}

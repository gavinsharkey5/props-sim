"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useApp } from "@/store/app";
import type { EvalProp } from "@/lib/evaluate";
import { americanToDecimal, decimalToAmerican, formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import { atdStake } from "@/lib/atd";
import { parlayProb } from "@/lib/sgpCorr";
import { BookBadge, Headshot, TeamLogo, cx } from "./ui";
import { PlacedToggle, usePlaced } from "./edges/common";
import { SortArrow, useSort } from "./sortable";
import ParlayBuilder from "./ParlayBuilder";
import { IHammer, IScale, ISparkles, ITarget, ITrendUp } from "./icons";

/** Exchanges don't take parlays. */
const NO_PARLAY = new Set(["kalshi", "polymarket", "novig", "prophetx"]);

/** One bet that can go in a parlay: a player's Anytime TD, a main line, or one alt line (e.g. o79.5 Rush+Rec Yards). */
/** type: which list the leg came from (used by the builder, which mixes main lines, alt lines and Anytime TDs). */
export interface Leg { e: EvalProp; label: string; book: string; odds: number; p: number; edge: number; type?: LegType; side?: "over" | "under"; line?: number }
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
/** A leg can go in a parlay: one of your books, not an exchange, positive edge, and passes Leg hit and Stars only. */
const legOk = (l: Leg, books: string[], pr: ParlayPrefs, stars?: Set<string>, anyEdge = false) =>
  books.includes(l.book) && !NO_PARLAY.has(l.book) && (anyEdge || l.edge > 0) && l.p * 100 >= pr.minLegHit && !(pr.starsOnly && stars && !stars.has(l.e.player.id));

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

export default function ParlayBoard({ kind, pool: allPool, books, fmt, stars: listStars, playsPool, playsHelp, top, buildFrom, buildStars }: { kind: ParlayKind; pool: Leg[]; books: string[]; fmt: OddsFormat; stars?: Set<string>; buildStars?: Set<string> /* star list for Build mode, on every tab */; playsPool?: Leg[]; playsHelp?: string; top?: ReactNode; buildFrom?: Leg[] /* Build mode: main, alt and ATD legs together */ }) {
  const setGrid = useApp((st) => st.setGrid);
  const key = kind === "atd" ? "pvParlay" : kind === "main" ? "pvMainParlay" : "pvLadParlay";
  const saved = useApp((st) => st.grid[key]);
  const pr: ParlayPrefs = { ...(kind === "atd" ? DEFAULT_PARLAY : DEFAULT_LADDER_PARLAY), starsOnly: !!listStars?.size, ...(saved ?? {}) }; // your stars by default
  // Build mode mixes every leg type, so the ★ Stars only filter is offered on every tab there (ATD suggestions stay star-free)
  const stars = pr.build && buildFrom ? buildStars ?? listStars : listStars;
  const set = (patch: Partial<ParlayPrefs>) => setGrid({ [key]: { ...pr, ...patch } });
  const sport = useApp((st) => st.sport);
  const unit = useApp((st) => st.settings.flatStakes?.[sport] ?? 20);
  const stakeU = pr.stakeU ?? 0.5; // parlays default to half a unit
  /** Suggested stake: ATD parlays follow the ATD stake table; main and ladder parlays are a set number of units. */
  const stakeOf = (x: Parlay) => (kind === "atd" ? atdStake(x.odds, x.ev) : Math.round(unit * stakeU * 100) / 100);
  const build = !!pr.build;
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
    return `${home ? g.opp.abbr : g.team.abbr} @ ${home ? g.team.abbr : g.opp.abbr}`;
  }, [pool]);
  const sameGame = pr.sameGame || !!oneGame;
  const correlated = sport !== "NBA";
  const list = useMemo(() => (build ? [] : combineParlays(pool, books, { ...pr, sameGame }, stars)), // eslint-disable-next-line react-hooks/exhaustive-deps
    [build, pool, books, stars, pr.legs, pr.sort, pr.minHit, pr.minEv, pr.minLegHit, sameGame, pr.starsOnly, pr.anyEdge]);
  const buildPool = useMemo(() => (build ? (buildFrom ?? pool).filter((l) => legOk(l, books, pr, stars, !!pr.anyEdge)) : []), // eslint-disable-next-line react-hooks/exhaustive-deps
    [build, buildFrom, pool, books, stars, pr.minLegHit, pr.starsOnly, pr.anyEdge]);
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
  const isPlaced = usePlaced();
  const rankOf = new Map(page.map((x, i) => [x, i + 1]));
  const { sorted: shown, props: sp } = useSort(page, {
    rank: (x) => rankOf.get(x), legs: (x) => x.legs[0]?.e.player.name, book: (x) => x.book, parlay: (x) => x.dec, hit: (x) => x.p,
    fair: (x) => 1 / x.p, ev: (x) => x.ev, stake: (x) => stakeOf(x), placed: (x) => (isPlaced(`parlay|${x.key}`) ? 1 : 0),
  }, ["rank", "legs", "book"]);
  const capped = list.length - allowed.length; // held back by Max per player
  const usd = (x: number) => `$${x % 1 ? x.toFixed(2) : x}`;

  // the sidebar fits the visible height from where it sits, and scrolls on its own
  const railRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const fit = () => {
      if (window.innerWidth < 1100) { el.style.maxHeight = ""; return; }
      el.style.maxHeight = `${Math.max(240, window.innerHeight - Math.max(0, el.getBoundingClientRect().top) - 16)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    document.addEventListener("scroll", fit, true); // the page scrolls inside the content area, not the window
    return () => { window.removeEventListener("resize", fit); document.removeEventListener("scroll", fit, true); };
  }, []);
  /** A built parlay of only Anytime TDs follows the ATD stake table; anything else is the set number of units. */
  const stakeFor = (odds: number, ev: number, legs?: Leg[]) => ((legs ? legs.every((l) => l.e.market.key === "anytime_td") : kind === "atd") ? atdStake(odds, ev) : Math.round(unit * stakeU * 100) / 100);
  const defaults = kind === "atd" ? DEFAULT_PARLAY : DEFAULT_LADDER_PARLAY;
  const reset = () => set({ minLegHit: defaults.minLegHit, minHit: HIT_FLOOR[kind][pr.legs], minEv: defaults.minEv, maxPerPlayer: defaults.maxPerPlayer, sameGame: false });

  const segBtn = (on: boolean) => cx("flex h-full flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[13px] font-semibold transition-colors", on ? "bg-pos/15 text-pos" : "text-muted hover:text-fg");
  const seg = "flex h-9 w-full items-center rounded-lg border border-line bg-bg/40 p-0.5";

  // left filter sidebar: every control stacked and labelled; the table gets the rest of the width
  const sidebar = (
    <aside ref={railRef} className="flex flex-col gap-5 rounded-xl border border-line bg-panel p-4 [scrollbar-width:thin] min-[1100px]:sticky min-[1100px]:top-4 min-[1100px]:overflow-y-auto min-[1100px]:overscroll-contain" aria-label="Parlay filters">
      <Group label="Mode">
        <div className={seg}>
          <button onClick={() => set({ build: false })} className={segBtn(!build)} title="Ready-made combinations, ranked"><ISparkles className="h-4 w-4" />Suggested</button>
          <button onClick={() => set({ build: true })} className={segBtn(build)} title="Pick your own legs and price them at every book"><IHammer className="h-4 w-4" />Build</button>
        </div>
      </Group>
      {!build && (
        <Group label="Legs">
          <div className={seg}>
            {counts.map((n) => <button key={n} onClick={() => set({ legs: n, minHit: HIT_FLOOR[kind][n] })} className={segBtn(pr.legs === n)}>{n}</button>)}
          </div>
        </Group>
      )}
      {!build && (
        <Group label="Sort by">
          <div className="flex flex-col gap-1">
            {([["balanced", "Balanced", IScale, "EV × hit"], ["ev", "Best EV", ITrendUp, "EV first"], ["likely", "Most likely", ITarget, "Hit first"]] as const).map(([k, l, Icon, hint]) => (
              <button key={k} onClick={() => set({ sort: k })}
                className={cx("flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-semibold", pr.sort === k ? "border-pos/40 bg-pos/10 text-pos" : "border-transparent text-muted hover:bg-panel-2 hover:text-fg")}>
                <Icon className="h-4 w-4" />{l}<span className="ml-auto text-[11px] font-normal text-dim">{hint}</span>
              </button>
            ))}
          </div>
        </Group>
      )}
      <Group label={build ? "Leg filter" : "Odds filters"}>
        <div className="flex flex-col gap-3">
          <Slider label={atdUi ? "Score chance ≥" : "Leg hit ≥"} help={atdUi ? "Each player's chance to score" : "Each leg's chance to hit"} value={pr.minLegHit} max={90} step={5} suffix="%" on={(v) => set({ minLegHit: v })} />
          {!build && <Slider label="Parlay hit ≥" help="Chance every leg hits" value={pr.minHit} max={50} step={1} suffix="%" on={(v) => set({ minHit: v })} />}
          {!build && <Slider label="EV ≥" help="Expected profit per $1 staked" value={pr.minEv} max={200} step={5} suffix="%" on={(v) => set({ minEv: v })} />}
        </div>
      </Group>
      <Group label="Players">
        <div className="flex flex-col gap-3">
          <Switch label="Legs without an edge" help={build ? "Also list lines priced at or below fair, so you can add any rung" : "Let parlays use lines priced at or below fair too (the parlay still has to clear Parlay hit and EV)"} on={!!pr.anyEdge} set={(v) => set({ anyEdge: v })} />
          {playsPool && !(build && buildFrom) && <Switch label="Plays only" help={playsHelp ?? "Only legs on your Plays list"} on={playsOnly} set={(v) => set({ playsOnly: v })} />}
          {stars && <Switch label="★ Stars only" help="Only players on your star list" on={!!pr.starsOnly} tone="warn" set={(v) => set({ starsOnly: v })} />}
          {!build && !oneGame && <Switch label="Same-game legs" help="Books reprice these, so the payout may be lower" on={pr.sameGame} set={(v) => set({ sameGame: v })} />}
          {!build && <Slider label="Max per player" help="0 = no limit" value={pr.maxPerPlayer} max={10} step={1} suffix="" on={(v) => set({ maxPerPlayer: v })} />}
        </div>
      </Group>
      <Group label="Stake">
        {atdUi ? (
          <span className="flex h-9 items-center rounded-lg border border-line px-3 text-[13px] text-muted" title="Anytime TD parlays use your ATD stake table">From your ATD table</span>
        ) : (
          <label className="flex h-9 items-center gap-1.5 rounded-lg border border-pos/50 px-3 text-[13px] text-muted" title={`Stake per parlay in units. Your 1u for ${sport} is ${usd(unit)} (change it on Plays or in Settings).`}>
            <input type="number" step={0.25} min={0} value={stakeU} onChange={(e) => set({ stakeU: Math.max(0, +e.target.value || 0) })} className="w-10 bg-transparent text-right font-semibold text-fg outline-none" />u
            <span className="ml-auto text-dim">{usd(Math.round(unit * stakeU * 100) / 100)} each</span>
          </label>
        )}
      </Group>
      <button onClick={reset} className="h-9 rounded-lg border border-line text-[13px] font-semibold text-muted hover:text-fg">Reset filters</button>
    </aside>
  );

  if (build) return (
    <div className="grid gap-4 min-[1100px]:grid-cols-[260px_minmax(0,1fr)]">
      {sidebar}
      <ParlayBuilder pool={buildPool} picks={buildFrom ? buildPicks : pr.picks ?? []} setPicks={(ids) => (buildFrom ? setGrid({ pvBuildPicks: ids }) : set({ picks: ids }))} fmt={fmt} stakeOf={stakeFor} stars={stars}
        legHitLabel={buildFrom ? "Hit" : kind === "atd" ? "Score" : "Leg hit"} mixed={!!buildFrom} />
    </div>
  );

  return (
    <div className="grid gap-4 min-[1100px]:grid-cols-[260px_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">{top}{sidebar}</div>
      <div className="flex min-w-0 flex-col gap-3">
      {oneGame && (
        <div className="rounded-xl border border-warn/40 bg-warn/5 px-4 py-3 text-[13px] text-muted">
          <b className="text-warn">Same-game parlays · {oneGame}</b>
          <span className="ml-2">Books price these in their SGP builder and adjust for legs that move together, so the book&apos;s payout is usually lower than shown here. {correlated ? "Our hit chance allows for how these legs move together (from 2025–26 NFL box scores), so it can be well above or below the legs multiplied." : "Our hit chance treats the legs as independent."} Check the real price before you bet.</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
        <span><b className="text-fg">{list.length}</b> {oneGame ? "same-game parlays" : "parlays"} · showing <b className="text-fg">{shown.length}</b></span>
        {capped > 0 && (
          <button onClick={() => set({ maxPerPlayer: 0 })} className="rounded-full border border-warn/50 bg-warn/10 px-2.5 py-0.5 text-[12px] text-warn hover:bg-warn/20" title="Set Max per player to 0 (no limit)">{capped} hidden by Max per player · show</button>
        )}
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-[13px]">
          <thead className="border-b border-line text-[11px] uppercase tracking-wider text-dim">
            <tr>
              <Th sort={sp("rank")} align="right" className="w-10" tip="Rank under the current sort (Balanced, Best EV or Most likely).">#</Th>
              <Th sort={sp("legs")} align="left" tip={kind === "atd"
                ? "Each player in the parlay, their Anytime TD price at this book, and their chance to score from your projection."
                : "Each leg in the parlay (player, line and market), its price at this book, and its chance to hit from your projection."}>
                <span className={cx("grid w-full items-center gap-3", kind === "atd" ? "grid-cols-[minmax(0,1fr)_64px_48px]" : "grid-cols-[minmax(0,1fr)_150px_58px_48px]")}>
                  <span>Legs</span>{kind !== "atd" && <span>Bet</span>}<span className="text-right">Price</span><span className="text-right">{kind === "atd" ? "Score" : "Leg hit"}</span>
                </span>
              </Th>
              <Th sort={sp("book")} tip="The one book offering every leg. A parlay must be placed at a single book; if several books have all the legs, the best-paying one is shown.">Book</Th>
              <Th sort={sp("parlay")} tip="What the parlay pays at this book: every leg's odds multiplied together.">Parlay</Th>
              <Th sort={sp("hit")} tip="Chance every leg hits. Legs in different games: each leg's chance multiplied. Legs in the same game: allows for how those stats move together (the smaller number is the legs multiplied).">Hit</Th>
              <Th sort={sp("fair")} tip="Fair odds for the parlay from its Hit chance, the price it would pay with no edge either way. Parlay odds longer than this mean you have an edge.">Fair</Th>
              <Th sort={sp("ev")} tip="Expected value per $1: Hit chance × payout − 1, the same edge formula used across the site. +50% means you expect $0.50 profit per $1 over time.">EV</Th>
              <Th sort={sp("stake")} tip={kind === "atd" ? "Suggested stake from your ATD stake table, using the parlay's odds and EV, and what it wins if every leg hits." : "Suggested stake (the units set above × your 1u) and what it wins if every leg hits."}>Stake</Th>
              <Th sort={sp("placed")} pop="right" tip="Mark the parlay as placed so you can keep track. Marks clear after about a day.">Placed</Th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-muted">No parlays clear these filters. Lower Parlay hit or EV, or switch to 2 legs.</td></tr>
            )}
            {shown.map((x) => (
              <tr key={x.key} className="border-t border-line/50 align-middle">
                <td className="px-2 py-2 text-right tabular-nums text-dim">{rankOf.get(x)}</td>
                <td className="px-2 py-2">
                  <div className="flex flex-col gap-1">
                    {x.legs.map((l) => (
                      <div key={l.e.player.id} className={cx("grid items-center gap-3", kind === "atd" ? "grid-cols-[minmax(0,1fr)_64px_48px]" : "grid-cols-[minmax(0,1fr)_150px_58px_48px]")}>
                        <span className="flex min-w-0 items-center gap-2" title={`${l.e.player.name} · ${l.e.player.pos} · ${l.e.team.abbr} ${l.e.game.homeId === l.e.team.id ? "vs" : "@"} ${l.e.opp.abbr}`}>
                          <Headshot name={l.e.player.name} color={l.e.team.color} size={22} src={l.e.player.headshot} />
                          <TeamLogo team={l.e.team} size={14} />
                          <span className="truncate font-semibold text-fg">{l.e.player.name}</span>
                          {stars?.has(l.e.player.id) && <span className="text-[12px] text-warn" title="On your star list">★</span>}
                                                  </span>
                        {kind !== "atd" && <span className="truncate font-semibold text-up">{l.label}</span>}
                        <span className="text-right font-bold tabular-nums text-strong">{formatOdds(l.odds, fmt)}</span>
                        <span className="text-right tabular-nums text-muted">{(l.p * 100).toFixed(0)}%</span>
                      </div>
                    ))}
                    {x.sameGame && !oneGame && <span className="text-[11px] text-warn">Same game: the book will reprice this</span>}
                  </div>
                </td>
                <td className="px-2 py-2 text-center"><span className="inline-flex" title={x.book}><BookBadge book={x.book} size="sm" iconOnly /></span></td>
                <td className="px-2 py-2 text-center text-[14px] font-bold tabular-nums text-strong">{formatOdds(Math.round(x.odds), fmt)}</td>
                <td className="px-2 py-2 text-center font-semibold tabular-nums text-fg">{(x.p * 100).toFixed(1)}%
                  {Math.abs(x.p - x.pInd) >= 0.005 && <div className={cx("text-[11px] font-normal", x.p > x.pInd ? "text-pos" : "text-neg")} title="Legs multiplied, as if independent">{(x.pInd * 100).toFixed(1)}% indep.</div>}</td>
                <td className="px-2 py-2 text-center tabular-nums text-muted">{formatOdds(Math.round(probToAmerican(x.p)), fmt)}</td>
                <td className={cx("px-2 py-2 text-center font-bold tabular-nums", x.ev >= 0.5 ? "text-up" : "text-pos")}>{formatPct(x.ev)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-center">
                  <div className="font-bold tabular-nums text-strong">{usd(stakeOf(x))}</div>
                  <div className="text-[11px] tabular-nums text-dim">to win {usd(Math.round(stakeOf(x) * (x.dec - 1)))}</div>
                </td>
                <td className="px-2 py-2 text-center"><span className="inline-flex"><PlacedToggle k={`parlay|${x.key}`} /></span></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {(allowed.length > shown.length || capped > 0) && (
          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-line px-4 py-3 text-[13px]">
            {allowed.length > shown.length && (
              <button onClick={() => setLimit((n) => n + PAGE)} className="rounded-lg border border-pos/50 bg-pos/10 px-4 py-1.5 font-semibold text-pos hover:bg-pos/20">
                Show {Math.min(PAGE, allowed.length - shown.length)} more <span className="font-normal text-muted">· {allowed.length - shown.length} left</span>
              </button>
            )}
            {capped > 0 && (
              <button onClick={() => set({ maxPerPlayer: 0 })} className="rounded-lg border border-line px-4 py-1.5 text-muted hover:text-fg" title="Max per player is holding these back">
                Show all {list.length} (remove Max per player)
              </button>
            )}
          </div>
        )}
        <div className="border-t border-line px-4 py-2 text-[11px] text-dim">
          Each parlay is priced at one book: payout = the legs&apos; odds multiplied; chance to hit = each leg&apos;s chance multiplied, except same-game legs, which allow for how those stats move together (NFL and CFB). One leg per player.
          Kalshi and Polymarket are left out since they don&apos;t take parlays. Only legs with a positive edge are used.
          {kind === "atd" ? " Stake comes from your ATD table at the parlay's odds and EV." : ` Stake is ${stakeU}u of your ${usd(unit)} unit.`}{kind === "atd" ? "" : kind === "main" ? (playsOnly ? " Legs are your plays (main lines at your edge floor), at each book's own line and price." : " Legs are main lines (either side), at each book's own line and price.") : " Legs are alt lines from the Ladders list (overs above the main line), at each book's own price."}
        </div>
      </div>
      </div>
    </div>
  );
}

/** A labelled control group in the toolbar. */
function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">{label}</span>
      {children}
    </div>
  );
}

/** A labelled slider with its value; the number can also be typed. */
function Slider({ label, help, value, max, step, suffix, on }: { label: string; help: string; value: number; max: number; step: number; suffix: string; on: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1" title={help}>
      <span className="flex items-center text-[13px] text-fg">
        {label}
        <span className="ml-auto flex items-center font-bold tabular-nums text-strong">
          <input type="number" min={0} step={step} value={value} onChange={(e) => on(Math.max(0, +e.target.value || 0))} className="w-12 bg-transparent text-right outline-none" />{suffix}
        </span>
      </span>
      <input type="range" min={0} max={Math.max(max, value)} step={step} value={value} onChange={(e) => on(+e.target.value)} className="h-1.5 w-full cursor-pointer accent-[var(--color-pos)]" />
      <span className="text-[11px] text-dim">{help}</span>
    </label>
  );
}

/** An on/off switch with a label. */
function Switch({ label, help, on, set, tone = "pos" }: { label: string; help: string; on: boolean; set: (v: boolean) => void; tone?: "pos" | "warn" }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => set(!on)} className="flex items-center gap-3 text-left" title={help}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cx("text-[13px]", on && tone === "warn" ? "text-warn" : "text-fg")}>{label}</span>
        <span className="text-[11px] text-dim">{help}</span>
      </span>
      <span className={cx("relative h-5 w-9 shrink-0 rounded-full border transition-colors", on ? (tone === "warn" ? "border-warn bg-warn" : "border-pos bg-pos") : "border-line bg-panel-2")}>
        <span className={cx("absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all", on ? "left-[18px] bg-white" : "left-0.5 bg-dim")} />
      </span>
    </button>
  );
}

/** Column header with a hover pop-up explaining it. The pop-up is placed on screen (clamped to the window), so it never runs off an edge. */
function Th({ tip, children, align = "center", className, sort }: { tip: string; children: React.ReactNode; align?: "left" | "center" | "right"; pop?: string; className?: string; sort?: { active: boolean; dir: 1 | -1; onSort: () => void } }) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const W = 272; // pop-up width (px)
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const want = align === "center" ? r.left + r.width / 2 - W / 2 : r.left;
    const left = Math.min(Math.max(8, want), window.innerWidth - W - 8);
    setPos({ left, top: r.bottom + 8 });
  };
  return (
    <th className={cx("px-3 py-2 font-semibold", align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center", className)}
      aria-sort={sort?.active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      <span onMouseEnter={(e) => show(e.currentTarget)} onMouseLeave={() => setPos(null)} onClick={sort?.onSort}
        className={cx("relative items-center gap-1", sort ? "cursor-pointer hover:text-fg" : "cursor-help", sort?.active && "text-fg", align === "left" ? "flex w-full" : "inline-flex border-b border-dotted border-dim/60")}>
        {children}{sort && <SortArrow active={sort.active} dir={sort.dir} />}
      </span>
      {pos && (
        <span role="tooltip" style={{ left: pos.left, top: pos.top, width: W }}
          className="pointer-events-none fixed z-[100] rounded-lg border border-line bg-panel-2 px-3 py-2 text-left text-[12px] font-normal normal-case leading-snug tracking-normal text-fg shadow-xl">
          {tip}
        </span>
      )}
    </th>
  );
}

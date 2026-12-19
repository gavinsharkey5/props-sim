"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/store/app";
import type { EvalProp } from "@/lib/evaluate";
import { americanToDecimal, decimalToAmerican, formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import { atdStake } from "@/lib/atd";
import { BookBadge, Headshot, TeamLogo, cx } from "./ui";
import { PlacedToggle } from "./edges/common";
import ParlayBuilder from "./ParlayBuilder";
import { IHammer, IScale, ISliders, ISparkles, IStar, ITarget, ITrendUp } from "./icons";

/** Exchanges don't take parlays. */
const NO_PARLAY = new Set(["kalshi", "polymarket", "novig", "prophetx"]);

/** One bet that can go in a parlay: a player's Anytime TD, or one ladder rung (e.g. o79.5 Rush+Rec Yards). */
export interface Leg { e: EvalProp; label: string; book: string; odds: number; p: number; edge: number }
export interface Parlay { key: string; book: string; legs: Leg[]; p: number; dec: number; odds: number; ev: number; sameGame: boolean }
export type ParlaySort = "balanced" | "ev" | "likely";
export type LegCount = 2 | 3 | 4;
export interface ParlayPrefs { legs: LegCount; sort: ParlaySort; minHit: number; minEv: number; minLegHit: number; sameGame: boolean; maxPerPlayer: number; starsOnly?: boolean; stakeU?: number; build?: boolean; picks?: string[] }
export const DEFAULT_PARLAY: ParlayPrefs = { legs: 2, sort: "balanced", minHit: 8, minEv: 15, minLegHit: 15, sameGame: false, maxPerPlayer: 3 };
export const DEFAULT_LADDER_PARLAY: ParlayPrefs = { legs: 2, sort: "balanced", minHit: 15, minEv: 15, minLegHit: 25, sameGame: false, maxPerPlayer: 3 };
/** default "Parlay hit" floor for each leg count */
const HIT_FLOOR: Record<ParlayKind, Record<LegCount, number>> = { atd: { 2: 8, 3: 3, 4: 1 }, ladder: { 2: 15, 3: 6, 4: 2.5 }, main: { 2: 15, 3: 6, 4: 2.5 } };
export type ParlayKind = "atd" | "ladder" | "main";

const POOL: Record<LegCount, number> = { 2: 80, 3: 40, 4: 24 }; // legs per book considered (best chance x edge first)

/** Main-line legs: each prop's main line (and books posting a different main line) at every book with a positive edge. */
export function mainLegs(evals: EvalProp[]): Leg[] {
  const out: Leg[] = [];
  for (const e of evals) {
    if (e.prop.alt || e.market.model.type === "multiDouble") continue;
    for (const b of e.books) {
      for (const over of [true, false]) {
        const odds = over ? b.over : b.under, p = over ? b.pOver : b.pUnder, edge = over ? b.edgeOver : b.edgeUnder;
        if (odds == null || p == null || edge == null || edge <= 0) continue;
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
 * Legs are treated as independent: chance all hit = product of each leg's chance; payout = product of decimal odds.
 */
/** A leg can go in a parlay: one of your books, not an exchange, positive edge, and passes Leg hit and Stars only. */
const legOk = (l: Leg, books: string[], pr: ParlayPrefs, stars?: Set<string>) =>
  books.includes(l.book) && !NO_PARLAY.has(l.book) && l.edge > 0 && l.p * 100 >= pr.minLegHit && !(pr.starsOnly && stars && !stars.has(l.e.player.id));

export function combineParlays(pool: Leg[], books: string[], pr: ParlayPrefs, stars?: Set<string>): Parlay[] {
  const byBook = new Map<string, Leg[]>();
  for (const l of pool) {
    if (!legOk(l, books, pr, stars)) continue;
    const list = byBook.get(l.book) ?? [];
    const dup = list.find((x) => x.e.player.id === l.e.player.id && x.label === l.label);
    if (dup) { if (l.odds > dup.odds) Object.assign(dup, l); continue; }
    list.push({ ...l });
    byBook.set(l.book, list);
  }
  const out: Parlay[] = [];
  const minHit = pr.minHit / 100, minEv = pr.minEv / 100;
  for (const [book, all] of byBook) {
    const legs = [...all].sort((a, b) => b.p * b.edge - a.p * a.edge).slice(0, POOL[pr.legs]);
    const pick: Leg[] = [];
    const walk = (from: number, p: number) => {
      if (pick.length === pr.legs) {
        const sameGame = new Set(pick.map((l) => l.e.game.id)).size < pick.length;
        const dec = pick.reduce((a, l) => a * americanToDecimal(l.odds), 1);
        const ev = p * dec - 1;
        if (ev >= minEv) out.push({ key: `${book}|${pick.map((l) => `${l.e.player.id}:${l.label}`).sort().join("+")}`, book, legs: [...pick], p, dec, odds: decimalToAmerican(dec), ev, sameGame });
        return;
      }
      for (let i = from; i < legs.length; i++) {
        const l = legs[i];
        if (p * l.p < minHit) continue; // chance only falls as legs are added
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

export default function ParlayBoard({ kind, pool, books, fmt, stars }: { kind: ParlayKind; pool: Leg[]; books: string[]; fmt: OddsFormat; stars?: Set<string> }) {
  const setGrid = useApp((st) => st.setGrid);
  const key = kind === "atd" ? "pvParlay" : kind === "main" ? "pvMainParlay" : "pvLadParlay";
  const saved = useApp((st) => st.grid[key]);
  const pr: ParlayPrefs = { ...(kind === "atd" ? DEFAULT_PARLAY : DEFAULT_LADDER_PARLAY), starsOnly: !!stars?.size, ...(saved ?? {}) }; // your stars by default
  const set = (patch: Partial<ParlayPrefs>) => setGrid({ [key]: { ...pr, ...patch } });
  const sport = useApp((st) => st.sport);
  const unit = useApp((st) => st.settings.flatStakes?.[sport] ?? 20);
  const stakeU = pr.stakeU ?? 0.5; // parlays default to half a unit
  /** Suggested stake: ATD parlays follow the ATD stake table; main and ladder parlays are a set number of units. */
  const stakeOf = (x: Parlay) => (kind === "atd" ? atdStake(x.odds, x.ev) : Math.round(unit * stakeU * 100) / 100);
  const build = !!pr.build;
  const list = useMemo(() => (build ? [] : combineParlays(pool, books, pr, stars)), // eslint-disable-next-line react-hooks/exhaustive-deps
    [build, pool, books, stars, pr.legs, pr.sort, pr.minHit, pr.minEv, pr.minLegHit, pr.sameGame, pr.starsOnly]);
  const buildPool = useMemo(() => (build ? pool.filter((l) => legOk(l, books, pr, stars)) : []), // eslint-disable-next-line react-hooks/exhaustive-deps
    [build, pool, books, stars, pr.minLegHit, pr.starsOnly]);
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
  const shown = allowed.slice(0, limit);
  const capped = list.length - allowed.length; // held back by Max per player
  const usd = (x: number) => `$${x % 1 ? x.toFixed(2) : x}`;

  const [filtersOpen, setFiltersOpen] = useState(false);
  const stakeFor = (odds: number, ev: number) => (kind === "atd" ? atdStake(odds, ev) : Math.round(unit * stakeU * 100) / 100);
  const fmtPct = (x: number) => `${+x.toFixed(1)}%`;

  // filters live in a panel that opens under the toolbar; a summary of them always shows
  const filterRows: { label: string; help: string; value: number; step: number; suffix: string; on: (v: number) => void; show: boolean }[] = [
    { label: kind === "atd" ? "Score chance ≥" : "Leg hit ≥", help: kind === "atd" ? "Each player's chance to score" : "Each leg's chance to hit", value: pr.minLegHit, step: 5, suffix: "%", on: (v) => set({ minLegHit: Math.max(0, v) }), show: true },
    { label: "Parlay hit ≥", help: "Chance every leg hits", value: pr.minHit, step: 1, suffix: "%", on: (v) => set({ minHit: Math.max(0, v) }), show: !build },
    { label: "EV ≥", help: "Expected profit per $1 staked", value: pr.minEv, step: 5, suffix: "%", on: (v) => set({ minEv: v }), show: !build },
    { label: "Max per player", help: "Times one player can appear in the list (0 = no limit)", value: pr.maxPerPlayer, step: 1, suffix: "", on: (v) => set({ maxPerPlayer: Math.max(0, Math.round(v)) }), show: !build },
  ];
  const summary = [
    `${kind === "atd" ? "Score" : "Leg hit"} ≥ ${fmtPct(pr.minLegHit)}`,
    ...(build ? [] : [`Parlay hit ≥ ${fmtPct(pr.minHit)}`, `EV ≥ ${fmtPct(pr.minEv)}`, pr.maxPerPlayer ? `Max ${pr.maxPerPlayer} per player` : "No player limit", pr.sameGame ? "Same-game allowed" : "No same-game"]),
  ];

  const segBtn = (on: boolean) => cx("flex h-full items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition-colors", on ? "bg-pos/15 text-pos" : "text-muted hover:text-fg");
  const seg = "flex h-9 items-center rounded-lg border border-line bg-bg/40 p-0.5";

  const toolbar = (
    <div className="rounded-xl border border-line bg-panel">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 px-4 py-3">
        <Group label="Mode">
          <div className={seg}>
            <button onClick={() => set({ build: false })} className={segBtn(!build)} title="Ready-made combinations, ranked"><ISparkles className="h-4 w-4" />Suggested</button>
            <button onClick={() => set({ build: true })} className={segBtn(build)} title="Pick your own legs and price them at every book"><IHammer className="h-4 w-4" />Build your own</button>
          </div>
        </Group>
        {!build && (
          <Group label="Legs">
            <div className={seg}>
              {counts.map((n) => (
                <button key={n} onClick={() => set({ legs: n, minHit: HIT_FLOOR[kind][n] })} className={cx(segBtn(pr.legs === n), "w-10 justify-center px-0")}>{n}</button>
              ))}
            </div>
          </Group>
        )}
        {!build && (
          <Group label="Sort by">
            <div className={seg}>
              {([["balanced", "Balanced", IScale, "EV × chance to hit"], ["ev", "Best EV", ITrendUp, "Highest expected value first"], ["likely", "Most likely", ITarget, "Highest chance to hit first"]] as const).map(([k, l, Icon, tip]) => (
                <button key={k} onClick={() => set({ sort: k })} className={segBtn(pr.sort === k)} title={tip}><Icon className="h-4 w-4" />{l}</button>
              ))}
            </div>
          </Group>
        )}
        {stars && (
          <Group label="Players">
            <button onClick={() => set({ starsOnly: !pr.starsOnly })} title="Only use players on your star list"
              className={cx("flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold", pr.starsOnly ? "border-warn/60 bg-warn/10 text-warn" : "border-line text-muted hover:text-fg")}>
              <IStar className="h-4 w-4" filled={pr.starsOnly} />{pr.starsOnly ? "Stars only" : "All players"}
            </button>
          </Group>
        )}
        <Group label="Stake">
          {kind === "atd" ? (
            <span className="flex h-9 items-center rounded-lg border border-line px-3 text-[13px] text-muted" title="Anytime TD parlays use your ATD stake table">ATD table</span>
          ) : (
            <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] text-muted" title={`Stake per parlay in units. Your 1u for ${sport} is ${usd(unit)} (change it on Plays or in Settings).`}>
              <input type="number" step={0.25} min={0} value={stakeU} onChange={(e) => set({ stakeU: Math.max(0, +e.target.value || 0) })} className="w-9 bg-transparent text-right font-semibold text-fg outline-none" />u
              <span className="text-dim">· {usd(Math.round(unit * stakeU * 100) / 100)}</span>
            </label>
          )}
        </Group>
        <div className="ml-auto">
          <Group label="Filters">
            <button onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}
              className={cx("flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-semibold", filtersOpen ? "border-pos/60 bg-pos/10 text-pos" : "border-line text-muted hover:text-fg")}>
              <ISliders className="h-4 w-4" />{filtersOpen ? "Hide filters" : "Edit filters"}
            </button>
          </Group>
        </div>
      </div>

      {filtersOpen && (
        <div className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-2 xl:grid-cols-5">
          {filterRows.filter((f) => f.show).map((f) => (
            <label key={f.label} className="flex flex-col gap-1 rounded-lg border border-line bg-bg/40 px-3 py-2">
              <span className="text-[12px] font-semibold text-fg">{f.label}</span>
              <span className="flex items-center gap-1">
                <input type="number" step={f.step} value={f.value} onChange={(e) => f.on(+e.target.value || 0)} className="w-full bg-transparent text-[16px] font-bold tabular-nums text-strong outline-none" />
                <span className="text-muted">{f.suffix}</span>
              </span>
              <span className="text-[11px] leading-snug text-dim">{f.help}</span>
            </label>
          ))}
          {!build && (
            <label className="flex cursor-pointer flex-col gap-1 rounded-lg border border-line bg-bg/40 px-3 py-2">
              <span className="text-[12px] font-semibold text-fg">Same-game legs</span>
              <span className="flex items-center gap-2 text-[14px] font-semibold text-strong">
                <input type="checkbox" checked={pr.sameGame} onChange={(e) => set({ sameGame: e.target.checked })} className="accent-[var(--color-pos)]" />{pr.sameGame ? "Allowed" : "Off"}
              </span>
              <span className="text-[11px] leading-snug text-dim">Books reprice same-game parlays, so the payout may be lower</span>
            </label>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5 text-[12px]">
        {summary.map((t) => (
          <button key={t} onClick={() => setFiltersOpen(true)} className="rounded-full border border-line bg-bg/40 px-2.5 py-0.5 text-muted hover:text-fg" title="Edit filters">{t}</button>
        ))}
        {!build && (
          <span className="ml-auto text-muted">
            <b className="text-fg">{list.length}</b> parlays · showing <b className="text-fg">{shown.length}</b>
            {capped > 0 && (
              <> · <button onClick={() => set({ maxPerPlayer: 0 })} className="text-warn underline-offset-2 hover:underline" title="Set Max per player to 0 (no limit)">{capped} hidden by Max per player</button></>
            )}
          </span>
        )}
      </div>
    </div>
  );

  if (build) return (
    <div className="flex flex-col gap-3">
      {toolbar}
      <ParlayBuilder pool={buildPool} picks={pr.picks ?? []} setPicks={(ids) => set({ picks: ids })} fmt={fmt} stakeOf={stakeFor} stars={stars}
        legHitLabel={kind === "atd" ? "Score" : "Leg hit"} />
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {toolbar}

      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <table className="w-full text-[13px]">
          <thead className="border-b border-line text-[11px] uppercase tracking-wider text-dim">
            <tr>
              <Th align="right" className="w-10" tip="Rank under the current sort (Balanced, Best EV or Most likely).">#</Th>
              <Th align="left" tip={kind === "atd"
                ? "Each player in the parlay, their Anytime TD price at this book, and their chance to score from your projection."
                : "Each rung in the parlay (player, line and market), its price at this book, and its chance to hit from your projection."}>
                <span className={cx("grid w-full items-center gap-3", kind === "atd" ? "grid-cols-[minmax(0,1fr)_64px_48px]" : "grid-cols-[minmax(0,1fr)_170px_64px_48px]")}>
                  <span>Legs</span>{kind !== "atd" && <span>Bet</span>}<span className="text-right">Price</span><span className="text-right">{kind === "atd" ? "Score" : "Leg hit"}</span>
                </span>
              </Th>
              <Th tip="The one book offering every leg. A parlay must be placed at a single book; if several books have all the legs, the best-paying one is shown.">Book</Th>
              <Th tip="What the parlay pays at this book: every leg's odds multiplied together.">Parlay</Th>
              <Th tip="Chance every leg hits: each leg's chance multiplied together (treated as independent).">Hit</Th>
              <Th tip="Fair odds for the parlay from its Hit chance, the price it would pay with no edge either way. Parlay odds longer than this mean you have an edge.">Fair</Th>
              <Th tip="Expected value per $1: Hit chance × payout − 1, the same edge formula used across the site. +50% means you expect $0.50 profit per $1 over time.">EV</Th>
              <Th tip={kind === "atd" ? "Suggested stake from your ATD stake table, using the parlay's odds and EV, and what it wins if every leg hits." : "Suggested stake (the units set above × your 1u) and what it wins if every leg hits."}>Stake</Th>
              <Th pop="right" tip="Mark the parlay as placed so you can keep track. Marks clear after about a day.">Placed</Th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-muted">No parlays clear these filters. Lower Parlay hit or EV, or switch to 2 legs.</td></tr>
            )}
            {shown.map((x, i) => (
              <tr key={x.key} className="border-t border-line/50 align-middle">
                <td className="px-3 py-2 text-right tabular-nums text-dim">{i + 1}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-1">
                    {x.legs.map((l) => (
                      <div key={l.e.player.id} className={cx("grid items-center gap-3", kind === "atd" ? "grid-cols-[minmax(0,1fr)_64px_48px]" : "grid-cols-[minmax(0,1fr)_170px_64px_48px]")}>
                        <span className="flex min-w-0 items-center gap-2">
                          <Headshot name={l.e.player.name} color={l.e.team.color} size={22} src={l.e.player.headshot} />
                          <TeamLogo team={l.e.team} size={14} />
                          <span className="truncate font-semibold text-fg">{l.e.player.name}</span>
                          {stars?.has(l.e.player.id) && <span className="text-[12px] text-warn" title="On your star list">★</span>}
                          <span className="shrink-0 text-[11px] text-dim">{l.e.player.pos} · {l.e.team.abbr} {l.e.game.homeId === l.e.team.id ? "vs" : "@"} {l.e.opp.abbr}</span>
                        </span>
                        {kind !== "atd" && <span className="truncate font-semibold text-up">{l.label}</span>}
                        <span className="text-right font-bold tabular-nums text-strong">{formatOdds(l.odds, fmt)}</span>
                        <span className="text-right tabular-nums text-muted">{(l.p * 100).toFixed(0)}%</span>
                      </div>
                    ))}
                    {x.sameGame && <span className="text-[11px] text-warn">Same game: the book will reprice this</span>}
                  </div>
                </td>
                <td className="px-3 py-2 text-center"><span className="inline-flex"><BookBadge book={x.book} size="sm" /></span></td>
                <td className="px-3 py-2 text-center text-[14px] font-bold tabular-nums text-strong">{formatOdds(Math.round(x.odds), fmt)}</td>
                <td className="px-3 py-2 text-center font-semibold tabular-nums text-fg">{(x.p * 100).toFixed(1)}%</td>
                <td className="px-3 py-2 text-center tabular-nums text-muted">{formatOdds(Math.round(probToAmerican(x.p)), fmt)}</td>
                <td className={cx("px-3 py-2 text-center font-bold tabular-nums", x.ev >= 0.5 ? "text-up" : "text-pos")}>{formatPct(x.ev)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-center">
                  <div className="font-bold tabular-nums text-strong">{usd(stakeOf(x))}</div>
                  <div className="text-[11px] tabular-nums text-dim">to win {usd(Math.round(stakeOf(x) * (x.dec - 1)))}</div>
                </td>
                <td className="px-3 py-2 text-center"><span className="inline-flex"><PlacedToggle k={`parlay|${x.key}`} /></span></td>
              </tr>
            ))}
          </tbody>
        </table>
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
          Each parlay is priced at one book: payout = the legs&apos; odds multiplied; chance to hit = each leg&apos;s chance multiplied (treated as independent). One leg per player.
          Kalshi and Polymarket are left out since they don&apos;t take parlays. Only legs with a positive edge are used.
          {kind === "atd" ? " Stake comes from your ATD table at the parlay's odds and EV." : ` Stake is ${stakeU}u of your ${usd(unit)} unit.`}{kind === "atd" ? "" : kind === "main" ? " Legs are main lines (either side), at each book's own line and price." : " Legs are rungs from the Ladders list (overs above the main line), at each book's own price."}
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

/** Column header with a hover pop-up explaining it. The pop-up is placed on screen (clamped to the window), so it never runs off an edge. */
function Th({ tip, children, align = "center", className }: { tip: string; children: React.ReactNode; align?: "left" | "center" | "right"; pop?: string; className?: string }) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const W = 272; // pop-up width (px)
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const want = align === "center" ? r.left + r.width / 2 - W / 2 : r.left;
    const left = Math.min(Math.max(8, want), window.innerWidth - W - 8);
    setPos({ left, top: r.bottom + 8 });
  };
  return (
    <th className={cx("px-3 py-2 font-semibold", align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center", className)}>
      <span onMouseEnter={(e) => show(e.currentTarget)} onMouseLeave={() => setPos(null)}
        className={cx("relative cursor-help items-center gap-1", align === "left" ? "flex w-full" : "inline-flex border-b border-dotted border-dim/60")}>
        {children}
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

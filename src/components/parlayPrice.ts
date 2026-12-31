import { useEffect, useMemo } from "react";
import type { EvalProp } from "@/lib/evaluate";
import { PHONE_NAMES } from "@/lib/markets";
import { americanToDecimal, decimalToAmerican } from "@/lib/odds";
import { parlayLink } from "@/lib/parlayLink";
import { parlayProb } from "@/lib/sgpCorr";
import type { Sport } from "@/lib/types";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { currentParlay, useParlaySlip } from "@/store/parlaySlip";
import { NO_PARLAY, PARLAY_PREFS, boardLegs, ladderRows, parlayKind, parlayStake } from "./boardLegs";
import type { Leg } from "./ParlayBoard";

/** One bet (player + label) with every book's price for it. */
export interface LegGroup { id: string; first: Leg; p: number; byBook: Map<string, Leg>; best: Leg }

export const legId = (l: Leg) => `${l.e.player.id}|${l.label}`;
export type LegSide = "over" | "under";
/** Over or under (Yes / No for binary markets). */
export const sideOf = (l: Leg): LegSide => l.side ?? (/^u\d|\sNo$/.test(l.label) ? "under" : "over");
export const lineOf = (l: Leg) => l.line ?? (parseFloat(l.label.slice(1)) || 0);
/** The book's own link for one leg at its price. */
export const linkOf = (l: Leg) => {
  const over = sideOf(l) === "over", atd = l.e.market.key === "anytime_td";
  const b = l.e.books.find((x) => x.book === l.book && (over ? x.over : x.under) === l.odds && (atd || x.line === lineOf(l)));
  return over ? b?.overLink : b?.underLink;
};
/** "o14.5 Rec Yds", "ATD". */
export const phoneText = (l: Leg) => {
  const m = l.e.market, name = PHONE_NAMES[m.key] ?? m.short;
  return m.key === "anytime_td" ? name : m.binary ? `${name} ${sideOf(l) === "over" ? "Yes" : "No"}` : `${/^[ou][\d.]+/.exec(l.label)?.[0] ?? ""} ${name}`.trim();
};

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

type StakeOf = (book: string, odds: number, ev: number, legs?: Leg[]) => number;

/** What the picked legs pay at each of `books`, and the copy of it the Slip button shows. */
export function priceParlay(chosen: LegGroup[], books: string[], stakeOf: StakeOf, pricedAt?: string) {
  const lacks = (book: string) => chosen.filter((g) => !g.byBook.has(book)).map((g) => g.id);
  /** Your books that can't take the whole parlay, the closest first. */
  const partial = chosen.length < 2 ? [] : books.map((book) => ({ book, missing: lacks(book) })).filter((b) => b.missing.length).sort((a, b) => a.missing.length - b.missing.length);
  const p = parlayProb(chosen.map((g) => g.first)); // same-game legs allow for how they move together
  const offers = chosen.length < 2 ? [] : books.filter((b) => !lacks(b).length).map((book) => {
    const legs = chosen.map((g) => g.byBook.get(book)!);
    const dec = legs.reduce((a, l) => a * americanToDecimal(l.odds), 1);
    return { book, legs, dec, odds: decimalToAmerican(dec), p, ev: p * dec - 1 };
  }).sort((a, b) => b.ev - a.ev);
  const copy = JSON.stringify({
    legs: chosen.map((g) => ({ id: g.id, name: g.first.e.player.name, text: phoneText(g.first), photo: g.first.e.player.headshot, team: g.first.e.team })), pricedAt, partial,
    offers: [...offers].sort((a, b) => b.dec - a.dec).map((o) => ({ book: o.book, odds: o.odds, dec: o.dec, stake: stakeOf(o.book, o.odds, o.ev, o.legs), link: parlayLink(o.book, o.legs.map(linkOf)) ?? undefined })),
  });
  return { offers, partial, copy };
}

/** Keeps the Slip button's copy of your parlay up to date. `found`: how many of the picked legs are on this board. */
export function useSaveSlip(picks: string[], found: number, copy: string) {
  const slipCopy = picks.length > 0 && !found ? null : copy; // picks from another sport or hidden by filters: leave the saved copy alone
  const missing = picks.length - found;
  useEffect(() => {
    if (!slipCopy) return;
    const { parlay, save } = useParlaySlip.getState();
    const next = JSON.parse(slipCopy);
    // a game or filter hides some of the legs here: keep the fuller copy rather than price part of the parlay
    if (missing > 0 && (currentParlay(parlay, picks)?.legs.length ?? 0) > next.legs.length) return;
    save(picks.length ? { ...next, savedAt: Date.now() } : null);
  }, [slipCopy, picks, missing]);
}

const NO_PICKS: string[] = [];
/** A leg's id without its line: every line and side of one player's market shares it. */
const family = (id: string) => { const i = id.indexOf("|") + 1; return id.slice(0, i) + id.slice(i).replace(/^[ou][\d.]+ /, "").replace(/ (Yes|No)$/, ""); };
/** Your legs after a tap on one: it comes off if it was there, else it goes in, replacing any other line on the same player and market. */
export const togglePick = (picks: string[], id: string) => (picks.includes(id) ? picks.filter((x) => x !== id) : [...picks.filter((x) => family(x) !== family(id)), id]);

/** Your Build a Parlay legs on a page other than Parlays: add or remove one, and the Slip is priced the same way it is there. */
export function useParlayPicks(sport: Sport, evals: EvalProp[], minMoney: number) {
  const grid = useApp((s) => s.grid), setGrid = useApp((s) => s.setGrid);
  const { myBooks, flatStakes, betLimits } = useApp((s) => s.settings);
  const pricedAt = useData((s) => s.odds[sport]?.updatedAt);
  const picks = grid.pvBuildPicks ?? NO_PICKS;
  const chosen = useMemo(() => {
    if (!picks.length) return [];
    const who = new Set(picks.map((id) => id.slice(0, id.indexOf("|"))));
    const theirs = evals.filter((e) => who.has(e.player.id));
    const mainLine = new Map(theirs.filter((e) => !e.prop.alt).map((e) => [`${e.player.id}|${e.market.key}`, e.line]));
    const legs = boardLegs(theirs, ladderRows(theirs, myBooks, false, false, minMoney), mainLine, myBooks, minMoney).filter((l) => picks.includes(legId(l)));
    const byId = new Map(groupLegs(legs).map((g) => [g.id, g]));
    return picks.map((id) => byId.get(id)).filter((g): g is LegGroup => !!g);
  }, [picks, evals, myBooks, minMoney]);
  const priced = useMemo(() => evals.some((e) => e.fair), [evals]);
  const stakeU = grid[PARLAY_PREFS[parlayKind(grid.parlaySource, sport)]]?.stakeU ?? 0.5;
  const stakeOf: StakeOf = (book, odds, ev, legs) => parlayStake(priced && !!legs?.every((l) => l.e.market.key === "anytime_td"), odds, ev, flatStakes?.[sport] ?? 20, stakeU, betLimits, sport, book);
  const { copy } = priceParlay(chosen, myBooks.filter((b) => !NO_PARLAY.has(b)), stakeOf, pricedAt);
  useSaveSlip(picks, chosen.length, copy);
  return { picks, toggle: (id: string) => setGrid({ pvBuildPicks: togglePick(picks, id) }) };
}

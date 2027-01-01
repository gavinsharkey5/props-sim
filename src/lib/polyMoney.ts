"use client";
import { useEffect } from "react";
import { create } from "zustand";
import { betKey, depthOf, hasDepth, moneyAt, nextSlot, type Depth, type PolyBook } from "./polymarket";
import type { Sport } from "./types";
import { useNow } from "./useNow";

/** Order books by betKey. Null: looked, and it isn't there. */
const useBooks = create<Record<string, { depth: Depth | null; at: number }>>()(() => ({}));

const KEEP = 60_000; // an open prop is looked up again after this
const KEEP_MARKETS = 300_000;
const RETRY = 11_000; // Polymarket blocks for 10 seconds after too many requests

interface Ask { key: string; sport: Sport; gameId: string; watchers: number; group: number }
const asks = new Map<string, Ask>();
/** Prices that appear together are one group. */
let group = 0, groupAt = 0;
function groupNow() { const t = Date.now(); if (t - groupAt > 200) group++; groupAt = t; return group; }
const sent: number[] = [];
const games = new Map<string, { at: number; markets: Promise<Record<string, string>> }>();
let running = false;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function marketsOf(sport: Sport, gameId: string): Promise<Record<string, string>> {
  const g = games.get(gameId);
  if (g && Date.now() - g.at < KEEP_MARKETS) return g.markets;
  const markets = fetch(`/api/liquidity/${sport}?game=${encodeURIComponent(gameId)}`).then(async (r) => { if (!r.ok) throw new Error(`liquidity ${r.status}`); return (await r.json()).markets as Record<string, string>; });
  games.set(gameId, { at: Date.now(), markets });
  markets.catch(() => games.delete(gameId));
  return markets;
}

/** One request at a time, within Polymarket's limit. The prop opened last goes first, from its top line down, and closed ones are skipped. */
async function run() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const ask = [...asks.values()].filter((a) => a.watchers > 0).sort((a, b) => b.group - a.group)[0];
      if (!ask) break;
      const done = (depth: Depth | null) => { asks.delete(ask.key); useBooks.setState({ [ask.key]: { depth, at: Date.now() } }); };
      try {
        const slug = (await marketsOf(ask.sport, ask.gameId))[ask.key];
        if (!slug) { done(null); continue; }
        const now = Date.now(), at = nextSlot(sent, now);
        if (at > now) { await wait(at - now); continue; } // another prop may have been opened by then
        sent.push(now);
        if (sent.length > 20) sent.shift();
        const r = await fetch(`https://gateway.polymarket.us/v1/markets/${encodeURIComponent(slug)}/book`, { credentials: "omit", referrerPolicy: "no-referrer" });
        if (r.status === 429) { await wait(RETRY); continue; }
        if (!r.ok) throw new Error(`Polymarket ${r.status}`);
        done(depthOf(((await r.json()) as { marketData?: PolyBook }).marketData ?? {}));
      } catch (e) {
        console.warn("Polymarket amount failed", e);
        done(null); // asked again in a minute if it's still open
      }
    }
  } finally {
    running = false;
  }
}

/** Dollars available at a Polymarket price on screen, looked up when it appears. "loading" until known; null when that price isn't there now. */
export function usePolyMoney(b: { sport: Sport; gameId: string; playerId: string; market: string; line: number; side: "over" | "under"; odds: number }): number | "loading" | null {
  const { sport, gameId } = b, key = betKey(b.playerId, b.market, b.line);
  const book = useBooks((s) => s[key]);
  const now = useNow(), can = hasDepth(sport), due = can && (!book || now - book.at >= KEEP);
  useEffect(() => {
    if (!due) return;
    const ask = asks.get(key) ?? { key, sport, gameId, watchers: 0, group: groupNow() };
    ask.watchers++;
    asks.set(key, ask);
    void run();
    return () => { if (--ask.watchers <= 0 && asks.get(key) === ask) asks.delete(key); };
  }, [due, key, sport, gameId]);
  if (!can) return null;
  if (!book) return "loading";
  return (book.depth && moneyAt(book.depth[b.side], b.odds)) ?? null;
}

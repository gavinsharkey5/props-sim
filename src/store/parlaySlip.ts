"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Team } from "@/lib/types";

/** The parlay you built, priced, so the Slip button can show it on any page without loading the whole board. */
export interface ParlaySlip {
  legs: { id: string; name: string; text: string; photo?: string; team?: Team }[];
  /** Every book with all the legs, best payout first. `link` opens its bet slip with the legs in it. */
  offers: { book: string; odds: number; dec: number; stake: number; link?: string }[];
  /** Your other books: which legs (ids) each one doesn't have, fewest first. */
  partial?: { book: string; missing: string[] }[];
  pricedAt?: string; // ISO time of the prices
  savedAt: number;
}
export const useParlaySlip = create<{ parlay: ParlaySlip | null; save: (p: ParlaySlip | null) => void }>()(
  persist((set) => ({ parlay: null, save: (parlay) => set({ parlay }) }), { name: "propsim-parlay-slip", version: 1 }),
);

const DAY = 24 * 3600e3;
/** The saved parlay as it stands now: legs since removed are dropped, and a changed parlay has no prices until it is repriced. */
export function currentParlay(p: ParlaySlip | null, picks: string[], now = Date.now()): ParlaySlip | null {
  if (!p || now - p.savedAt > DAY) return null;
  const legs = p.legs.filter((l) => picks.includes(l.id));
  if (!legs.length) return null;
  return legs.length === p.legs.length ? p : { ...p, legs, offers: [], partial: [] };
}

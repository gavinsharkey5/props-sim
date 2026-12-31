"use client";
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import type { SlateBase } from "@/lib/data/provider";
import type { LineupGame } from "@/lib/lineupBoard";
import type { Lineup } from "@/lib/paper/lineups";
import { lowStarters, type LowStarters } from "@/lib/lowStarters";
import { useProjections } from "@/lib/useProjections";

/** games: null until loaded. failed: the last try didn't work, so what's shown may be old. */
interface LineupState { lineups: Record<string, Lineup>; games: LineupGame[] | null; source?: string; at?: string; failed: boolean; low: Record<string, LowStarters> }
export const useLineupStore = create<LineupState>()(() => ({ lineups: {}, games: null, failed: false, low: {} }));
const NONE: Record<string, LowStarters> = {};

/** The open page's warnings, worked out once by LowMinutesLine and read by every tag on it. */
export const setLow = (low: Record<string, LowStarters>) => useLineupStore.setState({ low });
export const useLow = (key: string): LowStarters | undefined => useLineupStore((s) => s.low[key]);

/** Loads tonight's NBA lineups now and every minute while the page is in view. */
export function useLineupPolling(nba: boolean) {
  useEffect(() => {
    if (!nba) return;
    const load = () => {
      if (document.hidden) return;
      void fetch("/api/lineups").then((r) => r.json()).then((d) => {
        if (!d.games) throw new Error("no lineups");
        useLineupStore.setState({ games: d.games, source: d.source, at: d.at, failed: false, ...(Object.keys(d.lineups).length && { lineups: d.lineups }) });
      }).catch(() => useLineupStore.setState({ failed: true })); // keep what we have
    };
    load();
    const t = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", load); };
  }, [nba]);
}

/** Game and team (lowKey) -> starters your uploaded projections treat like bench players. NBA only. */
export function useLowStarters(slate: SlateBase): Record<string, LowStarters> {
  const nba = slate.sport === "NBA";
  const lineups = useLineupStore((s) => s.lineups);
  const { projections, isDefault } = useProjections(slate.sport);
  useLineupPolling(nba);
  return useMemo(() => (nba && !isDefault ? lowStarters(slate, projections, lineups) : NONE), [nba, isDefault, slate, projections, lineups]);
}

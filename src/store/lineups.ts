"use client";
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import type { SlateBase } from "@/lib/data/provider";
import type { NflBoard } from "@/lib/data/nflLineups";
import type { UnderdogPost } from "@/lib/data/underdog";
import type { LineupGame } from "@/lib/lineupBoard";
import type { Lineup } from "@/lib/paper/lineups";
import { lowStarters, type LowStarters } from "@/lib/lowStarters";
import { useProjections } from "@/lib/useProjections";

/** games: null until loaded. failed: the last try didn't work, so what's shown may be old. */
interface LineupState { lineups: Record<string, Lineup>; games: LineupGame[] | null; source?: string; at?: string; failed: boolean; low: Record<string, LowStarters>; posts: UnderdogPost[] }
export const useLineupStore = create<LineupState>()(() => ({ lineups: {}, games: null, failed: false, low: {}, posts: [] }));
const NONE: Record<string, LowStarters> = {};

/** The open page's warnings, worked out once by LowMinutesLine and read by every tag on it. */
export const setLow = (low: Record<string, LowStarters>) => useLineupStore.setState({ low });
export const useLow = (key: string): LowStarters | undefined => useLineupStore((s) => s.low[key]);

/** Runs `load` now and every minute while the page is in view. */
function useEveryMinute(load: () => void, on = true) {
  useEffect(() => {
    if (!on) return;
    const run = () => { if (!document.hidden) load(); };
    run();
    const t = setInterval(run, 60_000);
    document.addEventListener("visibilitychange", run);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", run); };
  }, [load, on]);
}

/** Loads tonight's NBA lineups. */
function loadLineups() {
  void fetch("/api/lineups").then((r) => r.json()).then((d) => {
    if (!d.games) throw new Error("no lineups");
    useLineupStore.setState({ games: d.games, source: d.source, at: d.at, failed: false, ...(Object.keys(d.lineups).length && { lineups: d.lineups }) });
  }).catch(() => useLineupStore.setState({ failed: true })); // keep what we have
}
export const useLineupPolling = (nba: boolean) => useEveryMinute(loadLineups, nba);

/** Loads @UnderdogNBA's posts. X charges for them, so only the Lineups page does this. */
function loadPosts() {
  void fetch("/api/lineups/news").then((r) => r.json()).then((d) => { if (d.posts) useLineupStore.setState({ posts: d.posts }); }).catch(() => {}); // keep what we have
}
export const usePostPolling = () => useEveryMinute(loadPosts);

/** Game and team (lowKey) -> starters your uploaded projections treat like bench players. NBA only. */
export function useLowStarters(slate: SlateBase): Record<string, LowStarters> {
  const nba = slate.sport === "NBA";
  const lineups = useLineupStore((s) => s.lineups);
  const { projections, isDefault } = useProjections(slate.sport);
  useLineupPolling(nba);
  return useMemo(() => (nba && !isDefault ? lowStarters(slate, projections, lineups) : NONE), [nba, isDefault, slate, projections, lineups]);
}

/** This week's NFL lineups, for the Lineups page only. `failed`: the last try didn't work, so what's shown may be old. */
interface NflState { board: NflBoard | null; at?: string; failed: boolean; posts: UnderdogPost[] }
const useNflStore = create<NflState>()(() => ({ board: null, failed: false, posts: [] }));
function loadNfl() {
  void fetch("/api/lineups/nfl").then((r) => r.json()).then((d) => {
    if (!d.board) throw new Error("no lineups");
    useNflStore.setState({ board: d.board, at: d.at, failed: false });
  }).catch(() => useNflStore.setState({ failed: true })); // keep what we have
}
/** @UnderdogNFL's posts. X charges for them, like the NBA ones. */
function loadNflPosts() {
  void fetch("/api/lineups/news?sport=NFL").then((r) => r.json()).then((d) => { if (d.posts) useNflStore.setState({ posts: d.posts }); }).catch(() => {}); // keep what we have
}
export function useNflLineups(): NflState {
  useEveryMinute(loadNfl);
  useEveryMinute(loadNflPosts);
  return useNflStore();
}

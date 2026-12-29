"use client";
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import type { SlateBase } from "@/lib/data/provider";
import type { Lineup } from "@/lib/paper/lineups";
import { lowStarters, type LowStarters } from "@/lib/lowStarters";
import { useProjections } from "@/lib/useProjections";

const useLineupStore = create<{ lineups: Record<string, Lineup> }>()(() => ({ lineups: {} }));
const NONE: Record<string, LowStarters> = {};

/** Game and team (lowKey) -> starters your uploaded projections treat like bench players. NBA only; lineups refresh every minute while the page is in view. */
export function useLowStarters(slate: SlateBase): Record<string, LowStarters> {
  const nba = slate.sport === "NBA";
  const lineups = useLineupStore((s) => s.lineups);
  const { projections, isDefault } = useProjections(slate.sport);
  useEffect(() => {
    if (!nba) return;
    const load = () => {
      if (document.hidden) return;
      void fetch("/api/lineups").then((r) => r.json()).then((d) => { if (d.lineups && Object.keys(d.lineups).length) useLineupStore.setState({ lineups: d.lineups }); }).catch(() => {}); // keep what we have
    };
    load();
    const t = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", load); };
  }, [nba]);
  return useMemo(() => (nba && !isDefault ? lowStarters(slate, projections, lineups) : NONE), [nba, isDefault, slate, projections, lineups]);
}

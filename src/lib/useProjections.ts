"use client";
import { useMemo } from "react";
import { useApp } from "@/store/app";
import { useAccess } from "@/store/access";
import { useSportData } from "@/store/data";
import { defaultProjections, isOwnSet } from "./defaults";
import { resolveSet, type ResolvedProj } from "./projections";
import type { Sport } from "./types";

const NONE: Record<string, ResolvedProj> = {};

/** The user's uploaded projections or, without any, the last-10 default. */
export function useProjections(sport: Sport) {
  const { slate } = useSportData(sport);
  const sets = useApp((s) => s.projectionSets);
  const activeId = useApp((s) => s.activeSet[sport]);
  const defaultEdges = useAccess((s) => s.defaultEdges);
  return useMemo(() => {
    const isDefault = !isOwnSet(activeId, sets);
    const averages = slate ? defaultProjections(slate, sport) : NONE;
    /** Default mode for most users: recent results only, with no fair odds or edges anywhere. */
    const hideEdges = isDefault && !defaultEdges;
    const projections = !isDefault ? resolveSet(activeId, sets) : hideEdges ? NONE : averages;
    return { projections, isDefault, hideEdges, rankBy: isDefault ? averages : projections };
  }, [slate, sport, sets, activeId, defaultEdges]);
}

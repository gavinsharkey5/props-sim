"use client";
import { useMemo } from "react";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { evaluateAll, type EvalProp } from "./evaluate";
import { useProjections } from "./useProjections";
import type { Sport } from "./types";

/** All evaluated props for a sport, using the active projection set + settings. */
export function useEvaluated(sport: Sport) {
  const { slate, odds, loading } = useSportData(sport);
  const overrides = useApp((s) => s.overrides);
  const settings = useApp((s) => s.settings);
  const side = useApp((s) => s.filters.side);

  const { projections, hideEdges } = useProjections(sport);

  const evals: EvalProp[] = useMemo(() => {
    if (!slate || !odds) return [];
    return evaluateAll(slate, odds.props, {
      projections, overrides: hideEdges ? {} : overrides, sim: settings.sim, fairSource: hideEdges ? "proj" : settings.fairSource, projWeight: settings.projWeight,
      sharpBooks: settings.sharpBooks, forcedSide: side, kellyFraction: settings.kellyFraction,
    });
  }, [slate, odds, projections, overrides, settings, side, hideEdges]);

  return { slate, odds, evals, loading, projections, hasProjections: Object.keys(projections).length > 0 };
}

"use client";
import dynamic from "next/dynamic";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import CardView from "./CardView";
import type { BoardKey } from "./GridView";

const GridView = dynamic(() => import("./GridView"), { ssr: false, loading: () => <div className="p-8 text-muted">Loading…</div> });

/** The Bet pages and the Odds Grid: same slate and toolbar, one route each. */
export default function BoardPage({ page }: { page: BoardKey }) {
  const sport = useApp((s) => s.sport);
  const { slate, evals, loading, hasProjections } = useEvaluated(sport);
  if (loading || !slate) return <div className="p-8 text-muted">Loading {sport} slate…</div>;
  // no projections: Plays has nothing to price, so it lists what has been hitting instead
  if (page === "plays" && !hasProjections && !evals.some((e) => e.fair)) return <CardView key={sport} slate={slate} evals={evals} trends />;
  return <GridView key={page} page={page} slate={slate} evals={evals} />;
}

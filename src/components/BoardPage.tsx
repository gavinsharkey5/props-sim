"use client";
import dynamic from "next/dynamic";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import type { BoardKey } from "./GridView";

const GridView = dynamic(() => import("./GridView"), { ssr: false, loading: () => <div className="p-8 text-muted">Loading…</div> });

/** The Bet pages and the Odds Grid: same slate and toolbar, one route each. */
export default function BoardPage({ page }: { page: BoardKey }) {
  const sport = useApp((s) => s.sport);
  const { slate, evals, loading } = useEvaluated(sport);
  if (loading || !slate) return <div className="p-8 text-muted">Loading {sport} slate…</div>;
  return <GridView key={page} page={page} slate={slate} evals={evals} />;
}

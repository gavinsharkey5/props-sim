"use client";
import GameBoard from "@/components/board/GameBoard";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";

export default function Page() {
  const sport = useApp((s) => s.sport);
  const { slate, evals, loading } = useEvaluated(sport);
  if (loading || !slate) return <div className="p-8 text-muted">Loading {sport} slate…</div>;
  return <GameBoard key={sport} slate={slate} evals={evals} />;
}

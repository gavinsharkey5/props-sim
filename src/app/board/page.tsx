"use client";
import GameBoard from "@/components/board/GameBoard";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";

export default function Page() {
  const sport = useApp((s) => s.sport);
  const { slate, loading } = useSportData(sport);
  if (loading || !slate) return <div className="p-8 text-muted">Loading {sport} slate…</div>;
  return <GameBoard key={sport} slate={slate} />;
}

"use client";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import MarketTabs from "@/components/MarketTabs";
import GameStrip from "@/components/GameStrip";
import DataStatus from "@/components/DataStatus";
import CardView from "@/components/CardView";

export default function PropsPage() {
  const sport = useApp((s) => s.sport);
  const { slate, evals, loading, hasProjections } = useEvaluated(sport);
  if (loading || !slate) return <div className="p-8 text-muted">Loading {sport} slate…</div>;
  return (
    <div className="space-y-3">
      <MarketTabs evals={evals} />
      <DataStatus sport={sport} />
      <GameStrip slate={slate} />
      <CardView slate={slate} evals={evals} hasProjections={hasProjections} />
    </div>
  );
}

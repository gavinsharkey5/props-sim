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
      <div className="flex items-center gap-4 rounded-xl border border-line bg-panel px-4 py-3">
        <div className="min-w-0 flex-1"><GameStrip slate={slate} bare /></div>
        <div className="shrink-0"><DataStatus sport={sport} /></div>
      </div>
      <MarketTabs evals={evals} />
      <CardView slate={slate} evals={evals} hasProjections={hasProjections} />
    </div>
  );
}

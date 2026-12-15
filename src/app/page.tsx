"use client";
import dynamic from "next/dynamic";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import MarketTabs from "@/components/MarketTabs";
import GameStrip from "@/components/GameStrip";
import DataStatus from "@/components/DataStatus";
import CardView from "@/components/CardView";

const GridView = dynamic(() => import("@/components/GridView"), { ssr: false, loading: () => <div className="p-8 text-muted">Loading grid…</div> });

export default function Home() {
  const sport = useApp((s) => s.sport);
  const view = useApp((s) => s.view);
  const { slate, evals, loading, hasProjections } = useEvaluated(sport);

  if (loading || !slate) return <div className="p-8 text-muted">Loading {sport} slate…</div>;

  return (
    <div className="space-y-3">
      {view === "card" && <MarketTabs evals={evals} />}
      {view === "card" && <DataStatus sport={sport} />}
      {view === "card" && <GameStrip slate={slate} />}
      {view === "card" ? <CardView slate={slate} evals={evals} hasProjections={hasProjections} /> : <GridView slate={slate} evals={evals} />}
    </div>
  );
}

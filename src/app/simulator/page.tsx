import { Suspense } from "react";
import SimulatorPage from "@/components/simulator/SimulatorPage";

export default function Page() {
  return <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}><SimulatorPage /></Suspense>;
}

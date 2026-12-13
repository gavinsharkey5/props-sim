import { Suspense } from "react";
import SimulatorRouter from "@/components/simulator/SimulatorRouter";

export default function Page() {
  return <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}><SimulatorRouter /></Suspense>;
}

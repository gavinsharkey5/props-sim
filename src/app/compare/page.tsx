import { Suspense } from "react";
import ComparePage from "@/components/compare/ComparePage";

export default function Page() {
  return <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}><ComparePage /></Suspense>;
}

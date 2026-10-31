"use client";
import { Suspense } from "react";
import PlayerDetail from "@/components/player/PlayerDetail";

export default function Page() {
  return (
    <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}>
      <PlayerDetail />
    </Suspense>
  );
}

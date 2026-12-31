"use client";
import { Suspense } from "react";
import SnapCounts from "@/components/snaps/SnapCounts";
import { useApp } from "@/store/app";

export default function RedZonePage() {
  const sport = useApp((s) => s.sport);
  if (sport !== "NFL") return <div className="mx-auto max-w-[1100px] rounded-xl bg-panel p-10 text-center text-muted">Red Zone is for the NFL. Switch sport to see it.</div>;
  return <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}><SnapCounts kind="redzone" /></Suspense>;
}

"use client";
import { Suspense } from "react";
import SnapCounts from "@/components/snaps/SnapCounts";
import { useApp } from "@/store/app";

export default function TargetsPage() {
  const sport = useApp((s) => s.sport);
  if (sport !== "NFL") return <div className="mx-auto max-w-[1100px] rounded-xl bg-panel p-10 text-center text-muted">Targets are for the NFL. Switch sport to see them.</div>;
  return <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}><SnapCounts kind="targets" /></Suspense>;
}

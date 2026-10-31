"use client";
import Link from "next/link";
import { useApp } from "@/store/app";
import { cx } from "./ui";

export default function ProjectionPicker({ compact }: { compact?: boolean }) {
  const { sport, projectionSets, activeSet, set } = useApp();
  const sets = projectionSets.filter((s) => s.sport === sport);
  const active = activeSet[sport] ?? "";
  if (!sets.length)
    return (
      <Link href="/projections" className="inline-flex h-9 items-center gap-2 rounded-lg border border-dashed border-pos/50 px-3 text-xs font-medium text-pos hover:bg-pos/10">
        + Upload projections
      </Link>
    );
  return (
    <label className={cx("inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2 text-xs", compact && "h-8")}>
      <span className="text-muted">Projections</span>
      <select
        value={active}
        onChange={(e) => set({ activeSet: { ...activeSet, [sport]: e.target.value || null } })}
        className="bg-transparent font-medium outline-none"
      >
        <option value="">None</option>
        {sets.map((s) => <option key={s.id} value={s.id}>{s.name}{s.blend ? " (blend)" : ""}</option>)}
      </select>
    </label>
  );
}

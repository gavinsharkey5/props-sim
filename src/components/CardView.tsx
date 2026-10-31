"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/store/app";
import { applyFilters, activeFilterCount } from "@/lib/filter";
import type { EvalProp } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import PropTable from "./PropTable";
import FiltersPanel from "./FiltersPanel";
import ProjectionPicker from "./ProjectionPicker";
import { IFilter } from "./icons";
import { cx } from "./ui";

export default function CardView({ slate, evals, hasProjections }: { slate: SlateBase; evals: EvalProp[]; hasProjections: boolean }) {
  const { filters, market, selectedGames, settings } = useApp();
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => applyFilters(evals, filters, market, selectedGames), [evals, filters, market, selectedGames]);
  const n = activeFilterCount(filters);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setOpen(true)} className={cx("inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium", n ? "border-pos/50 text-pos" : "border-line bg-panel text-muted hover:text-fg")}>
          <IFilter /> Filters{n ? ` · ${n}` : ""}
        </button>
        <ProjectionPicker />
        {settings.fairSource !== "proj" && <span className="rounded-md bg-panel-2 px-2 py-1 text-[11px] text-muted">Fair: {settings.fairSource === "sharp" ? "Sharp no-vig" : `Blend ${Math.round(settings.projWeight * 100)}% proj`}</span>}
        <span className="ml-auto text-xs text-muted">{rows.length.toLocaleString()} props</span>
      </div>
      {!hasProjections && settings.fairSource === "proj" && (
        <div className="rounded-lg border border-line bg-panel-2/50 px-3 py-2 text-xs text-muted">
          Projection, Fair and Edge fill in once you upload projections (or switch the fair-odds source to Sharp No-Vig in Settings).
        </div>
      )}
      <PropTable rows={rows} dvpTeams={slate.dvpTeams} />
      {open && <FiltersPanel slate={slate} onClose={() => setOpen(false)} />}
    </div>
  );
}

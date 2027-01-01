"use client";
import { useAccess } from "@/store/access";
import { useApp } from "@/store/app";

/** What Build a Parlay leaves out of its list. Hiding o/u is the owner's own extra, as on Props. */
export function useBuildHides() {
  const owner = useAccess((s) => s.owner), edge = useApp((s) => !!s.grid.buildHideEdge), ou = useApp((s) => !!s.grid.buildHideOu);
  return { owner, edge, ou: owner && ou };
}

/** The list's "Hide Edge" and "Hide o/u" checkboxes. `free`: no projections, so there is no edge to hide. */
export default function HideChecks({ free }: { free?: boolean }) {
  const { owner, edge, ou } = useBuildHides(), setGrid = useApp((s) => s.setGrid);
  const check = (label: string, help: string, on: boolean, set: (v: boolean) => void) => (
    <label title={help} className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-0.5 text-[13px] font-semibold text-muted hover:text-fg sm:gap-2 sm:px-1.5">
      <input type="checkbox" aria-label={label} checked={on} onChange={(ev) => set(ev.target.checked)} className="h-4 w-4 accent-[var(--color-fg)]" />{label}
    </label>
  );
  return (
    <>
      {!free && check("Hide Edge", "Leaves out the edge column", edge, (v) => setGrid({ buildHideEdge: v }))}
      {owner && check("Hide o/u", "Shows each line without over or under", ou, (v) => setGrid({ buildHideOu: v }))}
    </>
  );
}

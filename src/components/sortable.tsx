"use client";
import { useState } from "react";
import { cx } from "./ui";

export type SortVal = number | string | null | undefined;
export type Getters<T> = Record<string, (r: T) => SortVal>;
export interface SortState { key: string | null; dir: 1 | -1 }

/** Compare two cell values: blanks always last; numbers by value; text A→Z (case-insensitive). */
export function cmp(a: SortVal, b: SortVal, dir: 1 | -1): number {
  const na = a == null || a === "" || (typeof a === "number" && !Number.isFinite(a));
  const nb = b == null || b === "" || (typeof b === "number" && !Number.isFinite(b));
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return (a - b) * dir;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }) * dir;
}

/** Stable sort of rows by one column. Returns the rows untouched while no column is picked. */
export function sortRows<T>(rows: T[], getters: Getters<T>, s: SortState): T[] {
  const g = s.key ? getters[s.key] : undefined;
  if (!g) return rows;
  return rows.map((r, i) => [r, g(r), i] as const).sort((x, y) => cmp(x[1], y[1], s.dir) || x[2] - y[2]).map((x) => x[0]);
}

/**
 * Click-to-sort for any table. First click: numbers high→low, text A→Z; second click flips; third click goes
 * back to the table's own order.
 */
export function useSort<T>(rows: T[], getters: Getters<T>, text: string[] = [], start: SortState = { key: null, dir: -1 }) {
  const [s, setS] = useState<SortState>(start);
  const sorted = sortRows(rows, getters, s); // cheap: tables hold at most a few hundred rows
  /** For a sort menu: sorts by one column in its usual direction, or null for the table's own order. */
  const pick = (key: string | null) => setS({ key, dir: key && text.includes(key) ? 1 : -1 });
  return { sorted, sort: s, props: sortControl(s, setS, text), pick };
}

/** The ▲/▼ shown next to a sortable header. */
export function SortArrow({ active, dir }: { active: boolean; dir: 1 | -1 }) {
  return <span aria-hidden className={cx("text-[9px]", active ? "text-pos" : "text-dim/50")}>{active ? (dir === 1 ? "▲" : "▼") : "↕"}</span>;
}

/** A sortable header cell: the label is a button; the arrow shows the current direction. */
export function SortTh({ label, active, dir, onSort, className, title, align = "center", quiet }: {
  label: React.ReactNode; active: boolean; dir: 1 | -1; onSort: () => void; className?: string; title?: string; align?: "left" | "center" | "right";
  /** show the arrow only on the sorted column, for tables with many columns */
  quiet?: boolean;
}) {
  return (
    <th className={className} aria-sort={active ? (dir === 1 ? "ascending" : "descending") : undefined} title={title}>
      <button type="button" onClick={onSort}
        className={cx("inline-flex items-center gap-1 [font:inherit] [letter-spacing:inherit] [text-transform:inherit] hover:text-fg", active && "text-fg", align === "left" ? "" : align === "right" ? "flex-row-reverse" : "")}>
        {label}{(active || !quiet) && <SortArrow active={active} dir={dir} />}
      </button>
    </th>
  );
}

/** The same click cycle as useSort, for state kept by a parent (tables rendered by components made inside render). */
export function sortControl(s: SortState, set: (f: (o: SortState) => SortState) => void, text: string[] = []) {
  const first = (k: string): 1 | -1 => (text.includes(k) ? 1 : -1);
  const toggle = (k: string) => set((o) => (o.key !== k ? { key: k, dir: first(k) } : o.dir === first(k) ? { key: k, dir: (-o.dir) as 1 | -1 } : { key: null, dir: -1 }));
  return (k: string) => ({ active: s.key === k, dir: s.dir, onSort: () => toggle(k) });
}

/** American odds as a payout you can sort on (−110 < +100 < +150). */
export const oddsKey = (american: number | null | undefined) =>
  american == null || !Number.isFinite(american) ? null : american >= 100 ? 1 + american / 100 : american <= -100 ? 1 + 100 / -american : null;

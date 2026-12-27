"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import type { EvalProp } from "@/lib/evaluate";
import { BOOK_BY_KEY, type Team } from "@/lib/types";
import { BookBadge, EdgeHandle, Headshot, TeamLogo, cx, fmtTime } from "../ui";
import { IChevronDown, IFilter, IStar, IX } from "../icons";

/** Headshot ringed in the team color, with the team logo at the bottom right (or left, in the Slip). */
export function PlayerPic({ name, team, src, size = 42, left }: { name: string; team?: Team; src?: string; size?: number; left?: boolean }) {
  return (
    <span className="relative flex shrink-0 rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${team?.color ?? "var(--color-line-2)"}` }}>
      <Headshot name={name} color={team?.color} size={size} src={src} />
      {team && <span className={cx("absolute -bottom-1 flex rounded-full bg-bg p-0.5", left ? "-left-1.5" : "-right-1.5")}><TeamLogo team={team} size={size < 36 ? 14 : 18} /></span>}
    </span>
  );
}
export const PlayerPhoto = ({ e, size }: { e: EvalProp; size?: number }) => <PlayerPic name={e.player.name} team={e.team} src={e.player.headshot} size={size} />;

/** The player's position as a small badge, then the opponent's logo: "vs" at home, "@" on the road. */
export function PosMatchup({ e, size = 18 }: { e: EvalProp; size?: number }) {
  const home = e.game.homeId === e.team.id;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle">
      {e.player.pos && <span className="rounded bg-line px-1.5 text-[11px] font-bold leading-[18px] text-fg">{e.player.pos}</span>}
      <span role="img" aria-label={`${e.team.abbr} ${home ? "vs" : "at"} ${e.opp.abbr}`} title={`${e.team.name} ${home ? "vs" : "at"} ${e.opp.name}`} className="inline-flex items-center gap-1">{home ? "vs" : "@"}<TeamLogo team={e.opp} size={size} /></span>
    </span>
  );
}

export const money = (x: number) => `$${x.toLocaleString("en-US", { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const when = (iso: string) => `${new Date(iso).toLocaleDateString([], { weekday: "short" })} ${fmtTime(iso)}`;

/** Matches the width where the right-hand panel appears (min-[1400px] below). */
const WIDE = "(min-width: 1400px)";
export function useWide() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE), on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/** The right-hand panel: `rail` when the screen has room for it, `wide` when it is also open. */
export function useRail() {
  const rail = useWide();
  const closed = useApp((s) => !!s.grid.railClosed);
  return { rail, wide: rail && !closed };
}

/** Right-hand panel with player details and the bet slip. Closed, only its edge and the button to reopen it stay. `onClose` clears the selected bet, which would otherwise reopen in the drawer. */
export function SideRail({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const setGrid = useApp((s) => s.setGrid);
  return (
    <aside aria-label="Player details and bet slip" className={cx("sticky top-[calc(3.5rem+var(--view-y,0px))] -my-6 -mr-5 h-[calc(var(--view-h,100vh)-56px)] shrink-0 border-l border-line", open ? "w-[372px]" : "w-5")}>
      <EdgeHandle label={open ? "Hide player details and bet slip" : "Show player details and bet slip"} expanded={open} points={open ? "right" : "left"} className="-left-3.5 top-5" onClick={() => { if (open) onClose(); setGrid({ railClosed: open }); }} />
      {open && <div className="h-full overflow-y-auto px-5 py-6">{children}</div>}
    </aside>
  );
}

/** Player details on screens too narrow for the side panel. */
export function Drawer({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); back?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <div role="dialog" aria-modal="true" aria-label="Player details" onClick={(ev) => ev.stopPropagation()}
        className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-line bg-panel p-5 sm:inset-x-auto sm:inset-y-0 sm:right-0 sm:max-h-none sm:w-[400px] sm:rounded-none sm:border-l sm:border-t-0">
        <button ref={close} onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-2 text-muted hover:bg-panel-2 hover:text-fg"><IX /></button>
        {children}
      </div>
    </div>
  );
}

/** Open/closed state for a toolbar panel: Escape or a click anywhere else closes it. */
function usePopup() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") setOpen(false); };
    const away = (ev: MouseEvent) => { if (!ref.current?.contains(ev.target as Node)) setOpen(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", away);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("mousedown", away); };
  }, [open]);
  return { open, setOpen, ref };
}

/** Everything that rarely changes, behind one button. */
/** `phoneCount`: the count on phones, when some filters sit outside the panel on wider screens. */
export function FiltersButton({ count, phoneCount = count, label = "Filters", children }: { label?: React.ReactNode; count: number; phoneCount?: number; children: React.ReactNode }) {
  const { open, setOpen, ref } = usePopup();
  return (
    <div ref={ref} className="shrink-0 sm:relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={cx("flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] font-semibold text-fg sm:px-3", open ? "bg-panel-2" : "bg-panel hover:bg-panel-2")}>
        <IFilter className="bar-x1 h-3.5 w-3.5 text-muted" /> <span className="whitespace-nowrap">{label}</span>{count > 0 && <span className="hidden rounded-full bg-strong px-1.5 text-[11px] text-bg sm:inline">{count}</span>}{phoneCount > 0 && <span className="rounded-full bg-strong px-1.5 text-[11px] text-bg sm:hidden">{phoneCount}</span>}
      </button>
      {open && <div className="absolute inset-x-3 z-30 mt-2 max-h-[70vh] space-y-1 overflow-y-auto rounded-xl border border-line-2 bg-panel p-4 shadow-2xl sm:inset-x-auto sm:left-0 sm:w-80">{children}</div>}
    </div>
  );
}

export const ROW = "flex min-h-9 items-center justify-between gap-4 text-[13.5px] text-muted";
export function NumberRow({ label, unit, before, value, step, title, onChange }: { label: string; unit: string; before?: boolean; value: number; step: number; title?: string; onChange: (v: number) => void }) {
  return (
    <label className={ROW} title={title}>
      {label}
      <span className="flex h-8 items-center gap-1 rounded-lg border border-line bg-bg px-2.5">
        {before && unit}
        <input type="number" step={step} min={0} value={value} onChange={(ev) => onChange(+ev.target.value || 0)} className="w-12 bg-transparent text-right font-semibold text-fg outline-none" />
        {!before && unit}
      </span>
    </label>
  );
}
/** `phone`: only on phones, because wider screens show it as a ToggleButton. */
export function CheckRow({ label, on, title, phone, onChange }: { label: string; on: boolean; title?: string; phone?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={cx(ROW, "cursor-pointer", phone && "sm:hidden!")} title={title}>
      {label}
      <input type="checkbox" checked={on} onChange={(ev) => onChange(ev.target.checked)} className="h-4 w-4 accent-[var(--color-fg)]" />
    </label>
  );
}

/** Checkbox and a gold "★s": only your star players, overs only. Used on Parlays and beside Alt Lines on Plays. */
export function StarsCheck({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label title="Only your star players, overs only" className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-0.5 hover:bg-panel sm:gap-2 sm:px-2.5">
      <input type="checkbox" aria-label="Only your star players, overs only" checked={on} onChange={(ev) => onChange(ev.target.checked)} className="h-4 w-4 accent-[var(--color-fg)]" />
      <span aria-hidden className="flex items-end text-warn"><IStar className="h-[18px] w-[18px]" filled /><span className="mb-[0.5px] ml-0.5 text-[13px] font-bold leading-none">s</span></span>
    </label>
  );
}

/** "Fair Odds" checkbox beside the Filters button: shows each bet's fair odds in place of its edge. */
export function FairOddsCheck({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label title="Show fair odds instead of edge" className="flex h-9 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-1.5 text-[13px] font-semibold text-muted hover:text-fg sm:px-2.5">
      <input type="checkbox" aria-label="Show fair odds instead of edge" checked={on} onChange={(ev) => onChange(ev.target.checked)} className="h-4 w-4 accent-[var(--color-fg)]" />
      <span>Fair<span className="hidden sm:inline"> Odds</span></span>
    </label>
  );
}

/** A one-click on/off button. `compact` hides the word until the page is wide enough for it. */
export function ToggleButton({ icon, label, title, on, compact, onChange }: { icon: React.ReactNode; label: string; title: string; on: boolean; compact?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button aria-pressed={on} aria-label={label} title={`${title} (${on ? "on" : "off"})`} onClick={() => onChange(!on)}
      className={cx("flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold", on ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-dim hover:bg-panel hover:text-fg")}>
      {icon}<span className={compact ? "hidden @[1000px]:inline" : undefined}>{label}</span>
    </button>
  );
}

/** Sort order inside the Filters panel, for phones, where the toolbar has no room for it. */
export function SortRow<K extends string>({ value, options, onChange }: { value: K; options: readonly (readonly [K, string])[]; onChange: (k: K) => void }) {
  return (
    <label className={cx(ROW, "sm:hidden!")}>
      Sort
      <select value={value} onChange={(ev) => onChange(ev.target.value as K)} className="h-8 rounded-lg border border-line bg-bg px-2 font-semibold text-fg outline-none">
        {options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </label>
  );
}

/** A number that can be left blank for "no limit". */
export function OptRow({ label, unit, value, step, title, onChange }: { label: string; unit?: string; value: number | null; step: number; title?: string; onChange: (v: number | null) => void }) {
  return (
    <label className={ROW} title={title}>
      {label}
      <span className="flex h-8 items-center gap-1 rounded-lg border border-line bg-bg px-2.5">
        <input type="number" step={step} placeholder="Any" value={value ?? ""} onChange={(ev) => onChange(ev.target.value === "" ? null : +ev.target.value)} className="w-14 bg-transparent text-right font-semibold text-fg outline-none placeholder:text-dim" />
        {unit}
      </span>
    </label>
  );
}

const NONE: string[] = [];
/** Which of your books count, per sport. Shared by Plays, Player Cards, Ladders and Parlays. */
function useBooksFilter() {
  const sport = useApp((s) => s.sport);
  const setGrid = useApp((s) => s.setGrid);
  const mine = useApp((s) => s.settings.myBooks);
  const by = useApp((s) => s.grid.pvHiddenBooksBy);
  const hidden = useApp((s) => s.grid.pvHiddenBooksBy?.[s.sport] ?? s.grid.pvHiddenBooks) ?? NONE;
  const setHidden = (list: string[]) => setGrid({ pvHiddenBooksBy: { ...by, [sport]: list } });
  const isExchange = (k: string) => ["exchange", "prediction"].includes(BOOK_BY_KEY[k]?.type ?? "");
  // phones: two labeled groups in two columns. Wider screens: one plain list, exchanges first.
  const group = (title: string, keys: string[], className?: string) => keys.length > 0 && (
    <div className={className}>
      <div className="px-1.5 pb-1 text-[12px] font-semibold text-dim sm:hidden">{title}</div>
      <div className="grid grid-cols-2 gap-x-2 sm:grid-cols-1">
        {keys.map((k) => (
          <label key={k} className="flex min-h-10 min-w-0 cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-panel-2 sm:min-h-0">
            <input type="checkbox" checked={!hidden.includes(k)} onChange={(ev) => setHidden(ev.target.checked ? hidden.filter((x) => x !== k) : [...hidden, k])} className="h-4 w-4 shrink-0 accent-[var(--color-fg)] sm:h-auto sm:w-auto" />
            <BookBadge book={k} size="sm" className="text-fg max-sm:text-[13px]!" />
          </label>
        ))}
      </div>
    </div>
  );
  const list = (
    <div className="flex flex-col gap-3 sm:gap-0">
      {group("Sportsbooks", mine.filter((k) => !isExchange(k)))}
      {group("Exchanges", mine.filter(isExchange), "sm:order-first")}
      {hidden.length > 0 && <button onClick={() => setHidden([])} className="px-1.5 py-1 text-left text-[12px] font-semibold text-fg hover:underline max-sm:h-9 max-sm:rounded-lg max-sm:border max-sm:border-line max-sm:text-center max-sm:text-[13px]">Show All Books</button>}
    </div>
  );
  return { list, shown: mine.filter((b) => !hidden.includes(b)).length, total: mine.length };
}

/** Books dropdown on the toolbar. On phones it opens across the full width, like Filters. */
export function BooksButton() {
  const { open, setOpen, ref } = usePopup();
  const { list, shown, total } = useBooksFilter();
  return (
    <div ref={ref} className="shrink-0 sm:relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} title={`Choose which sportsbooks count (${shown} of ${total} on)`} className={cx("flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] text-muted sm:px-3", open ? "bg-panel-2" : "bg-panel hover:bg-panel-2")}>
        Books <b className={cx("font-semibold", shown < total ? "text-warn" : "text-fg")}>{shown}</b> <IChevronDown className="h-3 w-3 text-dim" />
      </button>
      {open && <div className="absolute inset-x-3 z-30 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-line-2 bg-panel p-3 text-[13.5px] shadow-2xl sm:inset-x-auto sm:left-0 sm:w-56 sm:p-2">{list}</div>}
    </div>
  );
}

/** The toolbar's first row on phones: search and the page menu. Books, Filters and the checkboxes wrap to the second row. Wider screens ignore it, so the toolbar stays on one line. */
export function ToolbarTop({ tools, children }: { tools: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex w-full items-center gap-2 sm:contents">
      {children}
      <div className="ml-auto flex items-center gap-2 sm:order-1">{tools}</div>
    </div>
  );
}

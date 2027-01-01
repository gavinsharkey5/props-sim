"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/store/app";
import type { EvalProp } from "@/lib/evaluate";
import { positionsFor, positionsOn, type BetFilters } from "@/lib/betFilters";
import { BOOK_BY_KEY, type Sport, type Team } from "@/lib/types";
import { BookBadge, EdgeHandle, Headshot, TeamLogo, cx } from "../ui";
import FitRow from "../FitRow";
import { IChevronDown, IFilter, IInfo, IScale, IStar, IThumb, IX } from "../icons";

/** Headshot ringed in the team color, with the team logo at the bottom right (or left, in the Slip). */
export function PlayerPic({ name, team, src, size = 52, left }: { name: string; team?: Team; src?: string; size?: number; left?: boolean }) {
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

/** A suggested stake: `atd` from the Anytime TD table, `max` lowered to your limit at the book. */
export interface Stake { amt: number; max: boolean; atd: boolean }
export const stakeTip = (s: Stake) => (s.max ? "Your bet limit at this book. Change it in Settings" : s.atd ? "From your Anytime TD stake table" : "1 unit");
/** Under a stake that was lowered to your limit at the book. */
export const MaxTag = () => <span className="block text-[11px] font-medium leading-tight text-warn">max</span>;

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

/**
 * Right-hand panel with player details and the bet slip. Closed, it takes no room: the page runs to the header's right edge, and a tab in the page's
 * margin (hence -ml-5, which cancels the row's gap-5) reopens it. `onClose` clears the selected bet, which would otherwise reopen in the drawer.
 */
export function SideRail({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const setGrid = useApp((s) => s.setGrid);
  const toggle = () => { if (open) onClose(); setGrid({ railClosed: open }); };
  return (
    <aside aria-label="Player details and bet slip" className={cx("sticky top-[calc(var(--head,3.5rem)+var(--view-y,0px))] -my-6 -mr-5 h-[calc(var(--view-h,100vh)-var(--head,56px))] shrink-0", open ? "w-[372px] border-l border-line" : "pointer-events-none z-10 -ml-5 w-5")}>
      <EdgeHandle label={open ? "Hide player details and bet slip" : "Show player details and bet slip"} expanded={open} points={open ? "right" : "left"} tab={!open} className={open ? "-left-3.5 top-5" : "pointer-events-auto right-0 top-3"} onClick={toggle} />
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
export function usePopup() {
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
export function FiltersButton({ count, phoneCount = count, label = "Filters", className, wide, children }: { wide?: boolean /* a roomier menu, for rows of buttons */; label?: React.ReactNode; count: number; phoneCount?: number; className?: string; children: React.ReactNode }) {
  const { open, setOpen, ref } = usePopup();
  const [left, setLeft] = useState(false); // open leftward, where the menu would run past the end of the toolbar
  const toggle = () => {
    const b = ref.current?.getBoundingClientRect(), bar = ref.current?.closest(".bar-cards, .bar-parlays")?.getBoundingClientRect(), w = wide ? 380 : 340;
    if (b) setLeft(b.left + w > (bar?.right ?? window.innerWidth) && b.right - w >= 0);
    setOpen(!open);
  };
  return (
    <div ref={ref} className={cx("shrink-0 sm:relative", className)}>
      <button onClick={toggle} aria-expanded={open} className={cx("flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] font-semibold text-fg sm:px-3", open ? "bg-panel-2" : "bg-panel hover:bg-panel-2")}>
        <IFilter className="bar-x1 h-3.5 w-3.5 text-muted" /> <span className="whitespace-nowrap">{label}</span>{count > 0 && <span className="hidden rounded-full bg-strong px-1.5 text-[11px] text-bg sm:inline">{count}</span>}{phoneCount > 0 && <span className="rounded-full bg-strong px-1.5 text-[11px] text-bg sm:hidden">{phoneCount}</span>}
      </button>
      {open && <div className={cx("absolute inset-x-3 z-30 mt-2 max-h-[70vh] space-y-1 overflow-y-auto rounded-xl border border-line-2 bg-panel p-4 shadow-2xl sm:inset-x-auto", left ? "sm:right-0" : "sm:left-0", wide ? "sm:w-[380px]" : "sm:w-[340px]")}>{children}</div>}
    </div>
  );
}

/** A small "i" that explains a filter on hover, focus or tap. Drawn on the page body so the scrolling Filters panel can't cut it off. */
export function InfoTip({ label, text, className, icon, area, room = 90 }: { room?: number /* space it needs above; with less, it opens below */; area?: React.RefObject<HTMLElement | null> /* hovering anywhere in this shows it too */; label: string; text: React.ReactNode; className?: string; icon?: React.ReactNode /* instead of the "i" */ }) {
  const id = useId();
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const show = (el: HTMLElement, room: number) => {
    const r = el.getBoundingClientRect(), left = Math.max(8, Math.min(r.left + r.width / 2 - 110, window.innerWidth - 228));
    setAt(r.top > room ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
  };
  const open = at != null, ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const hide = () => setAt(null);
    const away = (ev: PointerEvent) => { if (!ref.current?.contains(ev.target as Node)) hide(); }; // iPhones don't blur a tapped button
    document.addEventListener("pointerdown", away);
    const scrolled = (ev: Event) => { if ((ev.target as Node).contains(ref.current)) hide(); }; // not the injury ticker, which scrolls all the time
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", hide);
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("scroll", scrolled, true); window.removeEventListener("resize", hide); };
  }, [open]);
  useEffect(() => {
    const el = area?.current;
    if (!el) return;
    const enter = (ev: PointerEvent) => { if (ev.pointerType === "mouse" && ref.current) show(ref.current, room); };
    const leave = (ev: PointerEvent) => { if (ev.pointerType === "mouse") setAt(null); };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointerenter", enter); el.removeEventListener("pointerleave", leave); };
  }, [area, room]);
  return (
    <button ref={ref} type="button" aria-label={`About ${label}`} aria-describedby={open ? id : undefined} onClick={(ev) => { ev.preventDefault(); show(ev.currentTarget, room); }}
      onPointerEnter={(ev) => { if (ev.pointerType === "mouse") show(ev.currentTarget, room); }} onPointerLeave={(ev) => { if (ev.pointerType === "mouse" && !area) setAt(null); }}
      onFocus={(ev) => show(ev.currentTarget, room)} onBlur={() => setAt(null)}
      className={cx("relative inline-flex shrink-0 cursor-help rounded-full text-dim after:absolute after:-inset-2 hover:text-fg", className)}>
      {icon ?? <IInfo className="h-3.5 w-3.5" />}
      {at && createPortal(<span role="tooltip" id={id} style={at} className="pointer-events-none fixed z-[60] w-[220px] whitespace-normal rounded-lg border border-line-2 bg-panel px-3 py-2 text-left text-[12.5px] font-normal leading-snug text-fg shadow-2xl">{text}</span>, document.body)}
    </button>
  );
}
/** A filter's name, with its "i" when there is something to explain. */
export const RowLabel = ({ label, info }: { label: string; info?: string }) => <span className="flex items-center gap-1.5">{label}{info && <InfoTip label={label} text={info} />}</span>;

export const ROW = "flex min-h-9 items-center justify-between gap-4 text-[13.5px] text-muted";
export function NumberRow({ label, unit, before, value, step, info, onChange }: { label: string; unit: string; before?: boolean; value: number; step: number; info?: string; onChange: (v: number) => void }) {
  return (
    <label className={ROW}>
      <RowLabel label={label} info={info} />
      <span className="flex h-8 items-center gap-1 rounded-lg border border-line bg-bg px-2.5">
        {before && unit}
        <input aria-label={label} type="number" step={step} min={0} value={value} onChange={(ev) => onChange(+ev.target.value || 0)} className="w-12 bg-transparent text-right font-semibold text-fg outline-none" />
        {!before && unit}
      </span>
    </label>
  );
}
/** `phone`: only on phones, because wider screens show it as a ToggleButton. */
export function CheckRow({ label, on, info, phone, onChange }: { label: string; on: boolean; info?: string; phone?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={cx(ROW, "cursor-pointer", phone && "sm:hidden!")}>
      <RowLabel label={label} info={info} />
      <input aria-label={label} type="checkbox" checked={on} onChange={(ev) => onChange(ev.target.checked)} className="h-4 w-4 accent-[var(--color-fg)]" />
    </label>
  );
}

/** The row of tabs above a list: a filled bar, so the choices read as buttons and not as plain text. */
export const TAB_BAR = "gap-1 rounded-xl border border-line-2 bg-panel p-1";
export const tabCls = (on: boolean) => cx("h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[14px] font-semibold sm:px-3", on ? "bg-line-2 text-strong" : "text-muted hover:bg-panel-2 hover:text-fg");

/** Best price in a row on wide screens: odds, then one fixed-width book button (BookChip), so every row lines up. The block is centered in its cell. */
export const PRICE_GRID = "@[640px]:mx-auto @[640px]:grid @[640px]:w-[218px] @[640px]:max-w-full @[640px]:grid-cols-[66px_minmax(0,1fr)] @[640px]:items-center @[640px]:gap-x-2";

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
      <span>Fair<span className="bar-odds hidden sm:inline"> Odds</span></span>
    </label>
  );
}

/** An icon that turns something on or off, with its own "i" in the same box. Phones have less room, so the "i" sits outside there. */
function IconToggle({ icon, name, info, on, className, onChange }: { icon: React.ReactNode; name: string; info: string; on: boolean; className?: string; onChange: (v: boolean) => void }) {
  const box = useRef<HTMLSpanElement>(null);
  const tip = <><b className="block font-semibold text-strong">{name}</b><span className="text-muted">{info}</span></>;
  return (
    <span className={cx("flex shrink-0 items-center gap-1.5", className)}>
      <span ref={box} className={cx("flex h-9 items-center rounded-lg", on ? "bg-pos/15 text-pos ring-1 ring-inset ring-pos/50" : "bg-panel text-muted hover:bg-panel-2")}>
        <button type="button" aria-pressed={on} aria-label={name} onClick={() => onChange(!on)} className={cx("grid h-9 w-9 place-items-center rounded-lg sm:w-8", !on && "hover:text-fg")}>{icon}</button>
        <InfoTip area={box} label={name} text={tip} className="mr-2 after:-inset-x-1! max-sm:hidden" />
      </span>
      <InfoTip label={name} text={tip} className="mr-1 sm:hidden" />
    </span>
  );
}

/** Agrees and Fair Odds on the Plays toolbar. Phones have Agrees in the Filters menu instead. */
export function AgreesFairIcons({ agree, fair, onAgree, onFair }: { agree: boolean; fair: boolean; onAgree: (v: boolean) => void; onFair: (v: boolean) => void }) {
  return (
    <div role="group" aria-label="Agrees and Fair Odds" className="flex shrink-0 items-center gap-1">
      <IconToggle icon={<IThumb className="h-4 w-4" />} name="Agrees" info="Only bets that win if your projection is right. Doesn't affect Anytime TD." on={agree} onChange={onAgree} className="max-sm:hidden" />
      <IconToggle icon={<IScale className="h-4 w-4" />} name="Fair Odds" info="Shows each bet's fair odds in place of its edge." on={fair} onChange={onFair} />
    </div>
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

/** Phones: Sort, Market and Books share one row under the search. Wider screens ignore it, so the toolbar stays on one line. */
export const PickRow = ({ children }: { children: React.ReactNode }) => <FitRow className="w-full items-center gap-1.5 sm:contents">{children}</FitRow>;
/** Phones: Edge, Filters, the checkboxes and the live badge share the row under that. */
export const FilterRow = ({ children, empty }: { children: React.ReactNode; empty?: boolean /* nothing in it on phones */ }) => <FitRow className={cx("w-full items-center gap-1.5 sm:contents", empty && "max-sm:hidden")}>{children}</FitRow>;

const PICK = "flex h-9 items-center gap-1.5 rounded-lg bg-panel px-2.5 text-[13px] text-muted sm:px-3";
/** Sort dropdown on the toolbar. */
export function SortPick<K extends string>({ value, options, title, className, onChange }: { value: K; options: readonly (readonly [K, string])[]; title?: string; className?: string; onChange: (k: K) => void }) {
  return (
    <label title={title} className={cx(PICK, "min-w-32 flex-1 sm:min-w-0 sm:flex-none", className)}>
      <span className="bar-x1">Sort</span>
      <select aria-label="Sort" value={value} onChange={(ev) => onChange(ev.target.value as K)} className="min-w-0 bg-transparent font-semibold text-fg outline-none max-sm:w-full">
        {options.map(([k, l]) => <option key={k} value={k} className="bg-panel">{l}</option>)}
      </select>
    </label>
  );
}

/** "Group By" dropdown on the Plays toolbar, after Books. Phones have it in the Filters menu instead. */
export function GroupPick<K extends string>({ value, options, onChange }: { value: K; options: readonly (readonly [K, string])[]; onChange: (k: K) => void }) {
  return (
    <label title="Group the list by market, game, book or game time" className={cx(PICK, "bar-group shrink-0 whitespace-nowrap hover:bg-panel-2 max-sm:hidden")}>
      <span>Group<span className="bar-by"> By</span></span>
      <select aria-label="Group By" value={value} onChange={(ev) => onChange(ev.target.value as K)} className="-mr-5 cursor-pointer appearance-none bg-transparent pr-5 font-semibold text-fg outline-none">
        {options.map(([k, l]) => <option key={k} value={k} className="bg-panel">{l}</option>)}
      </select>
      <IChevronDown className="bar-chevron pointer-events-none h-3 w-3 shrink-0 text-dim" />
    </label>
  );
}

/** Sort as a row in the Filters menu, for toolbars where the market menu has its place. `phone`: only on phones, because wider screens show it on the page. */
export function SortRow<K extends string>({ label = "Sort By", phone, value, options, onChange }: { label?: string; phone?: boolean; value: K; options: readonly (readonly [K, string])[]; onChange: (k: K) => void }) {
  return (
    <label className={cx(ROW, phone && "sm:hidden!")}>
      <RowLabel label={label} />
      <select aria-label={label} value={value} onChange={(ev) => onChange(ev.target.value as K)} className="h-8 rounded-lg border border-line bg-bg px-2 font-semibold text-fg outline-none">
        {options.map(([k, l]) => <option key={k} value={k} className="bg-panel">{l}</option>)}
      </select>
    </label>
  );
}

/**
 * Markets on the toolbar, one or several at once. `picked` is empty when every market shows.
 * From there the first tick narrows to that market, more ticks add to it, and clearing the last one goes back to all.
 */
export function MarketMenu({ groups, picked, onChange }: { groups: { label: string; markets: { key: string; label: string }[] }[]; picked: string[]; onChange: (keys: string[]) => void }) {
  const { open, setOpen, ref } = usePopup();
  const has = new Set(picked);
  const group = groups.find((g) => g.markets.length === picked.length && g.markets.every((m) => has.has(m.key)));
  const label = !picked.length ? "All Markets" : picked.length === 1 ? groups.flatMap((g) => g.markets).find((m) => m.key === picked[0])?.label ?? "1 Market" : group ? group.label : `${picked.length} Markets`;
  const box = "h-4 w-4 shrink-0 accent-[var(--color-fg)]";
  const row = "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] text-fg hover:bg-panel-2 sm:min-h-8";
  return (
    <div ref={ref} className="bar-market min-w-28 flex-1 sm:relative sm:min-w-[7.5rem] sm:flex-none">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} title="Choose which markets to show" className={cx("flex h-9 w-full items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold sm:max-w-44 sm:px-3", open ? "bg-panel-2" : "bg-panel hover:bg-panel-2", picked.length ? "text-warn" : "text-fg")}>
        <span className="min-w-0 truncate">{label}</span><IChevronDown className="bar-chevron ml-auto h-3 w-3 shrink-0 text-dim" />
      </button>
      {open && (
        <div role="group" aria-label="Markets shown" className="absolute inset-x-3 z-30 mt-2 max-h-[60vh] overflow-y-auto rounded-xl border border-line-2 bg-panel p-2 shadow-2xl sm:inset-x-auto sm:left-0 sm:w-60">
          <label className={cx(row, "font-semibold")}><input type="checkbox" className={box} checked={!picked.length} onChange={() => onChange([])} />All Markets</label>
          {groups.map((g) => {
            const keys = g.markets.map((m) => m.key), on = keys.filter((k) => has.has(k)).length;
            return (
              <div key={g.label} className="mt-1 border-t border-line pt-1">
                {keys.length > 1 && <label className={cx(row, "font-semibold text-muted")}>
                  <input type="checkbox" className={box} checked={on === keys.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < keys.length; }} onChange={() => onChange(on === keys.length ? picked.filter((k) => !keys.includes(k)) : [...new Set([...picked, ...keys])])} />{g.label}
                </label>}
                {g.markets.map((m) => (
                  <label key={m.key} className={cx(row, keys.length > 1 && "pl-6")}><input type="checkbox" className={box} checked={has.has(m.key)} onChange={() => onChange(has.has(m.key) ? picked.filter((k) => k !== m.key) : [...picked, m.key])} />{m.label}</label>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Phones, on pages without a Filters button: turns off filters set on a computer or another page, so none is stuck on out of sight. */
export function ClearFilters({ count, onClear }: { count: number; onClear: () => void }) {
  if (!count) return null;
  return <button onClick={onClear} className="h-9 shrink-0 whitespace-nowrap rounded-lg bg-panel px-2.5 text-[13px] font-semibold text-warn sm:hidden">Clear {count} {count === 1 ? "Filter" : "Filters"}</button>;
}

/** One choice out of a few, as a row of buttons in the Filters menu. */
export function ChoiceRow<K extends string | number>({ label, info, value, options, onChange }: { label: string; info?: string; value: K; options: readonly (readonly [K, string])[]; onChange: (k: K) => void }) {
  return (
    <div className={cx(ROW, "whitespace-nowrap max-sm:gap-2")}>
      <RowLabel label={label} info={info} />
      <div role="group" aria-label={label} className={SEG}>
        {options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={segCls(value === k)}>{l}</button>)}
      </div>
    </div>
  );
}
const SEG = "flex h-8 shrink-0 items-center rounded-lg border border-line bg-bg p-0.5 text-[13px]";
const segCls = (on: boolean) => cx("flex h-full items-center whitespace-nowrap rounded-md px-2 sm:px-2.5", on ? "bg-line-2 font-semibold text-strong" : "text-muted hover:text-fg");

/** Lowest and highest odds on one line. Blank = no limit. */
export function OddsRangeRow({ label = "Odds Range", min, max, onChange }: { label?: string; min: number | null; max: number | null; onChange: (min: number | null, max: number | null) => void }) {
  const box = "h-8 w-[4.5rem] rounded-lg border border-line bg-bg px-2 text-center font-semibold text-fg outline-none placeholder:text-dim";
  const read = (v: string) => (v === "" ? null : +v);
  return (
    <div className={ROW}>
      <RowLabel label={label} info="Only shows prices between these two. -200 to +300 hides big favorites and long shots." />
      <span className="flex items-center gap-2">
        <input aria-label="Lowest Odds" type="number" step={25} placeholder="Any" value={min ?? ""} onChange={(ev) => onChange(read(ev.target.value), max)} className={box} />
        to
        <input aria-label="Highest Odds" type="number" step={25} placeholder="Any" value={max ?? ""} onChange={(ev) => onChange(min, read(ev.target.value))} className={box} />
      </span>
    </div>
  );
}

/** Top of the Filters menu: its name, and Reset while something is on. */
export function FiltersHead({ count, onReset }: { count: number; onReset: () => void }) {
  return (
    <div className="flex h-8 items-center justify-between text-[14px]">
      <b className="font-semibold text-strong">Filters</b>
      {count > 0 && <button type="button" onClick={onReset} className="-mr-2 h-8 rounded-lg px-2 text-[13px] font-semibold text-warn hover:bg-panel-2">Reset {count}</button>}
    </div>
  );
}

/** Hit rate, side, matchup and position, for the Filters menu. `ladders`: the list is all overs. */
export function BetFilterRows({ sport, value: f, ladders, onChange }: { sport: Sport; value: BetFilters; ladders?: boolean; onChange: (f: BetFilters) => void }) {
  const on = positionsOn(f, sport);
  return (
    <>
      <ChoiceRow label="L10 Hit Rate" info={`Only ${ladders ? "rungs" : "bets"} that hit this often in the player's last 10 games.`} value={f.hit ?? 0} options={[[0, "Any"], [60, "60%+"], [70, "70%+"], [80, "80%+"]]} onChange={(hit) => onChange({ ...f, hit: hit || undefined })} />
      {!ladders && <ChoiceRow label="Bet Side" info="Overs, unders or both. Yes bets count as overs." value={f.side ?? "both"} options={[["both", "Both"], ["over", "Over"], ["under", "Under"]]} onChange={(s) => onChange({ ...f, side: s === "both" ? undefined : s })} />}
      <ChoiceRow label="Matchup" info="Good Only keeps bets where the opponent's defense helps: the ones with a green Defense rank." value={f.goodMatchup ? "good" : "any"} options={[["any", "Any"], ["good", "Good Only"]]} onChange={(m) => onChange({ ...f, goodMatchup: m === "good" || undefined })} />
      <div className={ROW}>
        <RowLabel label="Position" info="Pick one or more. None picked shows everyone." />
        <div role="group" aria-label="Position" className={SEG}>
          {positionsFor(sport).map(([k, l]) => <button key={k} type="button" aria-pressed={on.includes(k)} onClick={() => onChange({ ...f, pos: on.includes(k) ? on.filter((p) => p !== k) : [...on, k] })} className={segCls(on.includes(k))}>{l}</button>)}
        </div>
      </div>
    </>
  );
}

/** A number that can be left blank for "no limit". */
export function OptRow({ label, unit, value, step, info, onChange }: { label: string; unit?: string; value: number | null; step: number; info?: string; onChange: (v: number | null) => void }) {
  return (
    <label className={ROW}>
      <RowLabel label={label} info={info} />
      <span className="flex h-8 items-center gap-1 rounded-lg border border-line bg-bg px-2.5">
        <input aria-label={label} type="number" step={step} placeholder="Any" value={value ?? ""} onChange={(ev) => onChange(ev.target.value === "" ? null : +ev.target.value)} className="w-14 bg-transparent text-right font-semibold text-fg outline-none placeholder:text-dim" />
        {unit}
      </span>
    </label>
  );
}

const NONE: string[] = [];
/** Turns every book in a list on or off at once. Books outside the list keep their setting. */
export function AllBooksButtons({ books, hidden, onChange, className }: { books: string[]; hidden: string[]; onChange: (hidden: string[]) => void; className?: string }) {
  const off = books.filter((k) => hidden.includes(k)).length, rest = hidden.filter((k) => !books.includes(k));
  const btn = "h-9 flex-1 whitespace-nowrap rounded-lg border border-line px-1.5 text-[13px] font-semibold text-fg hover:bg-panel-2 disabled:pointer-events-none disabled:text-dim sm:h-7 sm:border-0 sm:text-[12px]";
  return (
    <div className={cx("flex gap-2 sm:gap-1", className)}>
      <button type="button" disabled={off === 0} onClick={() => onChange(rest)} className={btn}>Select All</button>
      <button type="button" disabled={off === books.length} onClick={() => onChange([...rest, ...books])} className={btn}>Deselect All</button>
    </div>
  );
}

/** Which of your books count, per sport. Shared by Plays, Player Cards, Ladders and Parlays. */
export function useBooksFilter() {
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
      <AllBooksButtons books={mine} hidden={hidden} onChange={setHidden} className="sm:order-first sm:mb-1 sm:border-b sm:border-line sm:pb-1" />
      {group("Sportsbooks", mine.filter((k) => !isExchange(k)))}
      {group("Exchanges", mine.filter(isExchange), "sm:order-first")}
    </div>
  );
  return { list, mine, hidden, setHidden, shown: mine.filter((b) => !hidden.includes(b)).length, total: mine.length };
}

/** An empty list's message. Says so when it's empty because every book is off; `on` is how many count here (parlays leave out exchanges). */
export function EmptyNote({ on, children }: { on?: number; children: React.ReactNode }) {
  const { shown, hidden, setHidden } = useBooksFilter();
  if ((on ?? shown) > 0 || hidden.length === 0) return <>{children}</>;
  return <>No books are selected. <button type="button" onClick={() => setHidden([])} className="font-semibold text-fg underline">Select All</button></>;
}

/** Books dropdown on the toolbar. On phones it opens across the full width, like Filters. */
export function BooksButton() {
  const { open, setOpen, ref } = usePopup();
  const { list, shown, total } = useBooksFilter();
  return (
    <div ref={ref} className="shrink-0 sm:relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} title={`Choose which sportsbooks count (${shown} of ${total} on)`} className={cx("flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] text-muted sm:px-3", open ? "bg-panel-2" : "bg-panel hover:bg-panel-2")}>
        Books <b className={cx("font-semibold", shown < total ? "text-warn" : "text-fg")}>{shown}</b> <IChevronDown className="bar-chevron h-3 w-3 text-dim" />
      </button>
      {open && <div className="absolute inset-x-3 z-30 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-line-2 bg-panel p-3 text-[13.5px] shadow-2xl sm:inset-x-auto sm:left-0 sm:w-56 sm:p-2">{list}</div>}
    </div>
  );
}

/** Added to the Min Edge tip where defense has its own box. */
export const DEFENSE_TIP = " Defense is a separate minimum for markets like steals and blocks.";

/** A percent typed on the toolbar. While it is being typed a blank box changes nothing, so clearing it doesn't list every bet; leaving it blank puts the old number back.
 *  Phones: 20px text drawn at 60%, so it looks like 12px. iPhones zoom the page in (cutting off its right side) when a box with text under 16px is tapped; 20 leaves room for FitRow to shrink it. */
function EdgeInput({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-1 font-semibold text-fg sm:gap-1.5">
      <span style={{ width: `${Math.max(2, (draft ?? String(value)).length)}ch` }} className="relative box-content h-6 shrink-0 rounded-md bg-line px-1 tabular-nums ring-inset ring-line-2 focus-within:ring-2 sm:px-1.5">
      <input type="number" inputMode="decimal" min={0} step={step} aria-label={label} value={draft ?? value}
        onChange={(ev) => { setDraft(ev.target.value); if (ev.target.value !== "") onChange(Math.max(0, +ev.target.value)); }} onBlur={() => setDraft(null)}
        className="absolute left-0 top-0 h-full w-full bg-transparent p-0 text-center tabular-nums outline-none max-sm:h-10 max-sm:w-[166.67%] max-sm:origin-top-left max-sm:scale-60 max-sm:text-[20px]" />
      </span>%
    </span>
  );
}

/** Minimum edge on the toolbar. `defense` adds a second number in the same box, for defense markets only. */
export function MinEdgeBox({ value, info, step = 0.5, defense, onChange }: { value: number; info: string; step?: number; defense?: { value: number; onChange: (v: number) => void }; onChange: (v: number) => void }) {
  const part = "flex h-full cursor-text items-center gap-1 sm:gap-1.5";
  return (
    <div className="flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg bg-panel px-2 text-[12px] text-muted focus-within:bg-panel-2 hover:bg-panel-2 sm:px-3 sm:text-[13px]">
      <label className={part}>
        <span><span className="bar-min hidden sm:inline">Min </span>Edge</span>
        <InfoTip label="Min Edge" text={info} />
        <EdgeInput label="Minimum edge, percent" value={value} step={step} onChange={onChange} />
      </label>
      {defense && (
        <label className={cx(part, "bar-def ml-1.5 border-l border-line-2 pl-1.5 sm:ml-2.5 sm:pl-2.5")}>
          Defense
          <EdgeInput label="Minimum edge for defense markets, percent" value={defense.value} step={step} onChange={defense.onChange} />
        </label>
      )}
    </div>
  );
}

/** A number typed into a roomy phone box. A blank box changes nothing while typing, and leaving it blank puts the old number back. 16px text, so iPhones don't zoom in on it. */
export function PhoneNumber({ label, value, min, step, onChange, className, style }: { label: string; value: number; min: number; step: number; onChange: (v: number) => void; className?: string; style?: (text: string) => React.CSSProperties }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input type="number" inputMode="decimal" min={min} step={step} aria-label={label} value={draft ?? value} style={style?.(draft ?? String(value))} onFocus={(ev) => ev.target.select()}
      onChange={(ev) => { setDraft(ev.target.value); if (ev.target.value !== "" && +ev.target.value >= min) onChange(+ev.target.value); }} onBlur={() => setDraft(null)}
      className={cx("bg-transparent text-[16px] font-semibold tabular-nums text-fg outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none", className)} />
  );
}

/** Units to bet on each parlay, small enough to share a phone row. The number is 20px drawn at 70%, so iPhones don't zoom the page in when it is tapped. */
export function StakeChip({ value, each, help, onChange }: { value: number; each: string; help: string; onChange: (v: number) => void }) {
  return (
    <label title={help} className="flex h-9 shrink-0 cursor-text items-center gap-1.5 whitespace-nowrap rounded-lg bg-panel px-2.5 text-[13px] text-muted">
      <span className="flex items-center font-semibold text-fg">
        <span style={{ width: `${Math.max(3, String(value).length)}ch` }} className="relative box-content h-6 rounded-md bg-line px-1 ring-inset ring-line-2 focus-within:ring-2">
          <PhoneNumber label="Stake each, units" value={value} min={0} step={0.25} onChange={onChange} className="absolute left-0 top-0 h-[142.86%] w-[142.86%] origin-top-left scale-70 p-0 text-center text-[20px]!" />
        </span><span className="ml-0.5">u</span>
      </span>
      <span className="font-semibold tabular-nums">{each}</span>
    </label>
  );
}

/** Units to bet on each parlay: its own row on the phone toolbar. */
export function StakeBox({ value, each, info, onChange }: { value: number; each: string; info: string; onChange: (v: number) => void }) {
  return (
    <div className="order-1 w-full rounded-xl bg-panel px-3 sm:hidden"><FitRow className="h-12 items-center gap-3 text-[14px] text-muted">
      <span className="flex items-center gap-1.5 whitespace-nowrap font-semibold text-fg">Stake Each <InfoTip label="Stake" text={info} /></span>
      <label className="ml-auto flex h-9 w-28 shrink-0 cursor-text items-center gap-2 rounded-lg border border-line-2 bg-bg px-3 focus-within:border-muted">
        <PhoneNumber label="Stake each, units" value={value} min={0} step={0.25} onChange={onChange} className="w-full min-w-0 text-center" />
        <span className="font-semibold">u</span>
      </label>
      <span className="min-w-12 text-right text-[16px] font-bold tabular-nums text-strong">{each}</span>
    </FitRow></div>
  );
}

/** The toolbar's first row on phones: search and the page menu. The dropdowns, Filters and the checkboxes wrap to the rows under it. Wider screens ignore it, so the toolbar stays on one line. */
export function ToolbarTop({ tools, children }: { tools: React.ReactNode; children?: React.ReactNode /* the search; without one, phones show the page menu elsewhere (Build: beside the legs search) */ }) {
  return (
    <div className={children ? "flex w-full items-center gap-2 sm:contents" : "contents"}>
      {children}
      <div className={cx("bar-tools ml-auto flex items-center gap-2 sm:order-1", !children && "max-sm:hidden")}>{tools}</div>
    </div>
  );
}

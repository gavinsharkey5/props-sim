"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import type { EvalProp } from "@/lib/evaluate";
import { PickButton, PlacedToggle, Slip, placedKey, usePlaced } from "./edges/common";
import { oddsKey, sortRows, type Getters } from "./sortable";
import { atdStake, isAtdYes } from "@/lib/atd";
import { BookBadge, Headshot, cx, fmtTime } from "./ui";
import { IFilter, IX } from "./icons";
import DataStatus from "./DataStatus";
import GameStrip from "./GameStrip";
import PlayDetails, { betText } from "./plays/PlayDetails";
import type { SlateBase } from "@/lib/data/provider";
import LoadProjections from "./LoadProjections";
import ModelChips from "./model/ModelChips";

const NONE: string[] = [];

import { collectPlays, type Play } from "@/lib/plays";
export { collectPlays, type Play } from "@/lib/plays";

const edgeCls = (x: number) => (x >= 0.5 ? "text-up" : "text-pos");

/** Football market groups for the Plays tab. Combos go with their first stat (Pass+Rush → Passing, Rush+Rec → Rushing); First TD, 2+ TDs and kicking are "Other". */
export type PlayGroup = "all" | "pass" | "rush" | "rec" | "td" | "other";
export function groupOf(key: string): Exclude<PlayGroup, "all"> {
  if (key.startsWith("pass")) return "pass";
  if (key.startsWith("rush")) return "rush";
  if (key.startsWith("rec")) return "rec";
  if (key === "anytime_td") return "td";
  return "other";
}
const GROUPS: [PlayGroup, string][] = [["all", "All"], ["pass", "Passing"], ["rush", "Rushing"], ["rec", "Receiving"], ["td", "Anytime TD"], ["other", "Other"]];
const GROUP_LABEL = Object.fromEntries(GROUPS) as Record<PlayGroup, string>;
const SECTION_ORDER: Exclude<PlayGroup, "all">[] = ["pass", "rush", "rec", "td", "other"];

const SORTS = [["edge", "Best edge"], ["price", "Longest odds"], ["stake", "Biggest stake"], ["time", "Game time"], ["player", "Player"], ["team", "Team"], ["market", "Market"], ["placed", "Not placed first"]] as const;
type SortKey = (typeof SORTS)[number][0];
const ASC: SortKey[] = ["time", "player", "team", "market", "placed"];

const money = (x: number) => `$${x.toLocaleString("en-US", { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const when = (iso: string) => `${new Date(iso).toLocaleDateString([], { weekday: "short" })} ${fmtTime(iso)}`;
const playKey = (pl: Play) => `${pl.e.prop.id}|${pl.side}|${pl.line}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Matches the width where the right-hand panel appears (min-[1400px] below). */
const WIDE = "(min-width: 1400px)";
function useWide() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE), on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/**
 * `priced`: something on the slate has fair odds (checked before search and filters, so "no matches" isn't mistaken for "no projections").
 * `tools`: search, projections and the page menu. `filters`: the shared filters (market, bet types, live games), shown inside the Filters button; `filterCount` is how many of those are on.
 */
export default function PlaysList({ evals, fmt, priced, slate, notice, search, tools, filters, filterCount }: {
  evals: EvalProp[]; fmt: OddsFormat; priced: boolean; slate: SlateBase; notice?: React.ReactNode; search: React.ReactNode; tools: React.ReactNode; filters: React.ReactNode; filterCount: number;
}) {
  const floorPct = useApp((s) => s.edgePrefs.threshold);
  const setEdgePrefs = useApp((s) => s.setEdgePrefs);
  const alts = useApp((s) => s.grid.playsAlts ?? true); // alt ladders on unless switched off
  const setGrid = useApp((s) => s.setGrid);
  const allMyBooks = useApp((s) => s.settings.myBooks);
  const hidden = useApp((s) => s.grid.pvHiddenBooksBy?.[s.sport] ?? s.grid.pvHiddenBooks) ?? NONE; // per sport, shared with Player Cards
  const minOdds = useApp((s) => s.grid.pvMinOdds ?? null);
  const maxOdds = useApp((s) => s.grid.pvMaxOdds ?? null);
  const maxEdgePct = useApp((s) => s.grid.pvMaxEdge ?? null);
  const kellyMult = useApp((s) => s.settings.kellyFraction);
  const sport = useApp((s) => s.sport);
  const atdPct = useApp((s) => s.edgePrefs.atdThreshold ?? 1);
  const showFair = useApp((s) => !!s.grid.playsFair);
  const football = sport !== "NBA";
  const flatStakes = useApp((s) => s.settings.flatStakes);
  const setSettings = useApp((s) => s.setSettings);
  const unit = flatStakes?.[sport] ?? 20;
  /** Suggested stake: 1u on main and alt lines; Anytime TD Yes follows the ATD stake table. */
  const stakeOf = (pl: Play) => (isAtdYes(pl.e.market.key, pl.side) ? { amt: atdStake(pl.books[0].odds, pl.edge), atd: true } : { amt: unit, atd: false });
  const myBooks = useMemo(() => allMyBooks.filter((b) => !hidden.includes(b)), [allMyBooks, hidden]);

  const agree = useApp((s) => s.grid.playsAgree ?? false);
  const minLiquidity = useApp((s) => s.edgePrefs.minLiquidity ?? 10);
  const altMax = useApp((s) => s.grid.playsAltMax ?? 400);
  const plays = useMemo(
    () => collectPlays(evals, { myBooks, floor: floorPct / 100, alts: false, minOdds, maxOdds, maxEdge: maxEdgePct == null ? null : maxEdgePct / 100, minLiquidity, requireAgree: agree, atdFloor: football ? atdPct / 100 : null }),
    [evals, myBooks, floorPct, minOdds, maxOdds, maxEdgePct, football, atdPct, minLiquidity, agree],
  );
  const altPlays = useMemo(
    () => (alts ? collectPlays(evals, { myBooks, floor: floorPct / 100, alts: false, altsOnly: true, minOdds, maxOdds: Math.min(maxOdds ?? Infinity, altMax), maxEdge: maxEdgePct == null ? null : maxEdgePct / 100, minLiquidity, requireAgree: agree }) : []),
    [evals, myBooks, floorPct, alts, minOdds, maxOdds, altMax, maxEdgePct, minLiquidity, agree],
  );
  const groupPref = useApp((s) => (s.grid.playsGroup ?? "all") as PlayGroup);
  const counts = useMemo(() => {
    const c: Record<PlayGroup, number> = { all: 0, pass: 0, rush: 0, rec: 0, td: 0, other: 0 };
    for (const pl of [...plays, ...altPlays]) { c.all++; c[groupOf(pl.e.market.key)]++; }
    return c;
  }, [plays, altPlays]);
  const group: PlayGroup = !football || (groupPref === "other" && counts.other === 0) ? "all" : groupPref;
  const inGroup = (pl: Play) => group === "all" || groupOf(pl.e.market.key) === group;
  const shownPlays = football ? plays.filter(inGroup) : plays;
  const shownAlts = football ? altPlays.filter(inGroup) : altPlays;
  const groupLabel = GROUPS.find(([g]) => g === group)?.[1] ?? "";

  const toOpp = (pl: Play): EdgeOpp => ({
    key: `${pl.e.prop.id}|${pl.side}|${pl.line}`, e: pl.e, side: pl.side, line: pl.line, book: pl.books[0].book, odds: pl.books[0].odds,
    edge: pl.edge, p: pl.p, kelly: kellyFraction(pl.books[0].odds, pl.p) * kellyMult, altCount: 0, label: oppLabel(pl.e, pl.side, pl.line), bookCount: pl.books.length,
  });

  const [sortBy, setSortBy] = useState<SortKey>("edge");
  const isPlaced = usePlaced();
  const getters: Getters<Play> = {
    edge: (pl) => pl.edge, price: (pl) => oddsKey(pl.books[0]?.odds), stake: (pl) => stakeOf(pl).amt, time: (pl) => pl.e.game.start,
    player: (pl) => pl.e.player.name, team: (pl) => pl.e.team.abbr, market: (pl) => pl.e.market.label, placed: (pl) => (isPlaced(placedKey(pl.e.prop.id, pl.side, pl.line)) ? 1 : 0),
  };
  const order = (list: Play[]) => sortRows(list, getters, { key: sortBy, dir: ASC.includes(sortBy) ? 1 : -1 });
  // sections in the order they're drawn, so the first row on screen is the one the panel opens on
  const split = (list: Play[]): Section[] => {
    const l = order(list);
    if (!football || group !== "all") return l.length ? [{ key: "all", label: null, plays: l }] : [];
    return SECTION_ORDER.map((g) => ({ key: g, label: GROUP_LABEL[g], plays: l.filter((pl) => groupOf(pl.e.market.key) === g) })).filter((x) => x.plays.length);
  };
  const mainSections = split(shownPlays), altSections = split(shownAlts);
  const every = [...mainSections, ...altSections].flatMap((x) => x.plays);
  const mainPlays = mainSections.flatMap((x) => x.plays), nAlts = every.length - mainPlays.length; // alt lines are extra ways to bet the same players, so they stay out of the headline
  const total = mainPlays.reduce((t, pl) => t + stakeOf(pl).amt, 0);

  const wide = useWide();
  const [selKey, setSelKey] = useState<string | null>(null);
  // wide screens always show a play in the panel; smaller ones open it on a click
  const sel = every.find((pl) => playKey(pl) === selKey) ?? (wide ? every[0] : undefined);
  const row = { fmt, showFair, stakeOf, toOpp, selected: sel ? playKey(sel) : null, onSelect: (pl: Play) => setSelKey(playKey(pl)) };
  const details = sel && <PlayDetails key={playKey(sel)} pl={sel} fmt={fmt} action={<PickButton o={toOpp(sel)} />} />;

  const nFilters = filterCount + (agree ? 1 : 0) + (alts ? 0 : 1) + (minOdds != null || maxOdds != null ? 1 : 0) + (maxEdgePct != null ? 1 : 0);
  const box = "rounded-xl bg-panel px-6 py-10 text-center text-sm text-muted";

  return (
    <div className="flex items-start gap-8">
      <div className="@container mx-auto min-w-0 max-w-[1180px] flex-1 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">{mainPlays.length} {sport} {mainPlays.length === 1 ? "play" : "plays"}</h1>
            <p className="mt-1 text-[14px] text-muted">
              {mainPlays.length > 0 && <>{money(total)} total stake · </>}{nAlts > 0 && <>{nAlts} alt {nAlts === 1 ? "line" : "lines"} listed below · </>}{floorPct}%+ edge{football ? `, ${atdPct}%+ on Anytime TD` : ""}
            </p>
          </div>
          <DataStatus sport={sport} />
        </div>

        <div className="mt-5"><GameStrip slate={slate} bare /></div>
        {notice && <div className="mt-4">{notice}</div>}

        <div className="mt-5 flex flex-wrap items-center gap-2 @[680px]:flex-nowrap">
          {search}
          <label className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted">
            Sort
            <select value={sortBy} onChange={(ev) => setSortBy(ev.target.value as SortKey)} className="bg-transparent font-semibold text-fg outline-none">
              {SORTS.map(([k, l]) => <option key={k} value={k} className="bg-panel">{l}</option>)}
            </select>
          </label>
          <FiltersButton count={nFilters}>
            {filters}
            <NumberRow label="Minimum edge" unit="%" step={0.5} value={floorPct} onChange={(v) => setEdgePrefs({ threshold: Math.max(0, v) })} />
            {football && <NumberRow label="Minimum Anytime TD edge" unit="%" step={0.5} value={atdPct} onChange={(v) => setEdgePrefs({ atdThreshold: Math.max(0, v) })} />}
            <NumberRow label={`1 unit for ${sport}`} unit="$" before step={5} value={unit} onChange={(v) => setSettings({ flatStakes: { ...flatStakes, [sport]: Math.max(1, v || 1) } })} />
            <NumberRow label="Minimum liquidity" unit="$" before step={10} value={minLiquidity} title="Kalshi, Polymarket and exchange prices with less money available than this are ignored" onChange={(v) => setEdgePrefs({ minLiquidity: Math.max(0, v) })} />
            <CheckRow label="Projection agrees" title="Only bets where your projection is on the bet's side of the line" on={agree} onChange={(v) => setGrid({ playsAgree: v })} />
            <CheckRow label="Show alt lines" on={alts} onChange={(v) => setGrid({ playsAlts: v })} />
            {alts && <NumberRow label="Longest alt odds" unit="+" before step={50} value={altMax} title="Leave out long ladder rungs priced above this" onChange={(v) => setGrid({ playsAltMax: Math.max(100, v || 100) })} />}
            <CheckRow label="Show fair odds instead of edge" on={showFair} onChange={(v) => setGrid({ playsFair: v })} />
          </FiltersButton>
          <div className="ml-auto flex items-center gap-2">{tools}</div>
        </div>

        {football && (
          <div role="tablist" aria-label="Market group" className="no-scrollbar mt-4 flex gap-1 overflow-x-auto">
            {GROUPS.filter(([g]) => g !== "other" || counts.other > 0).map(([g, l]) => (
              <button key={g} role="tab" aria-selected={group === g} onClick={() => setGrid({ playsGroup: g })}
                className={cx("h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-[14px] font-semibold", group === g ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>
                {l} <span className={cx("ml-0.5 font-normal tabular-nums", group === g ? "text-muted" : "text-dim")}>{counts[g]}</span>
              </button>
            ))}
          </div>
        )}

        <div className="mt-4">
          {!priced ? <LoadProjections /> : every.length === 0 ? (
            <div className={box}>
              No {football && group !== "all" ? `${groupLabel} ` : ""}plays at {floorPct}%+ edge{football ? ` (${atdPct}%+ on Anytime TD)` : ""} right now. Try a lower edge{agree ? ", or turn off Projection agrees" : ""} under Filters.
            </div>
          ) : (
            <>
              {mainSections.map((x) => <PlaySection key={x.key} s={x} {...row} />)}
              {altSections.length > 0 && (
                <>
                  <div className="mt-10 border-t border-line pt-6">
                    <h2 className="text-[22px] font-bold tracking-[-0.02em] text-strong">Alt lines</h2>
                    <p className="mt-0.5 text-[13px] text-muted">{plural(shownAlts.length, "play")} priced up to +{altMax}, the best one per player and bet.</p>
                  </div>
                  {altSections.map((x) => <PlaySection key={x.key} s={x} {...row} />)}
                </>
              )}
            </>
          )}
          <p className="mt-8 text-[12px] text-dim">One play per bet: overlapping markets show only the best edge.{football ? " Anytime TD uses its own minimum edge." : " Double and triple-doubles are left out."}</p>
        </div>
      </div>

      {wide && (
        <aside aria-label="Player details and bet slip" className="sticky top-14 -my-6 -mr-5 h-[calc(100vh-56px)] w-[372px] shrink-0 overflow-y-auto border-l border-line px-5 py-6">
          {details && <div className="mb-6">{details}</div>}
          <Slip />
        </aside>
      )}
      {!wide && sel && <Drawer onClose={() => setSelKey(null)}>{details}</Drawer>}
    </div>
  );
}

/** Player details on screens too narrow for the side panel. */
function Drawer({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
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

/** Everything that rarely changes, behind one button. */
function FiltersButton({ count, children }: { count: number; children: React.ReactNode }) {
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
  return (
    <div ref={ref} className="sm:relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={cx("flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-semibold text-fg", open ? "bg-panel-2" : "bg-panel hover:bg-panel-2")}>
        <IFilter className="h-3.5 w-3.5 text-muted" /> Filters{count > 0 && <span className="rounded-full bg-strong px-1.5 text-[11px] text-bg">{count}</span>}
      </button>
      {open && <div className="absolute inset-x-3 z-30 mt-2 max-h-[70vh] space-y-1 overflow-y-auto rounded-xl border border-line-2 bg-panel p-4 shadow-2xl sm:inset-x-auto sm:left-0 sm:w-80">{children}</div>}
    </div>
  );
}

const ROW = "flex min-h-9 items-center justify-between gap-4 text-[13.5px] text-muted";
function NumberRow({ label, unit, before, value, step, title, onChange }: { label: string; unit: string; before?: boolean; value: number; step: number; title?: string; onChange: (v: number) => void }) {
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
function CheckRow({ label, on, title, onChange }: { label: string; on: boolean; title?: string; onChange: (v: boolean) => void }) {
  return (
    <label className={cx(ROW, "cursor-pointer")} title={title}>
      {label}
      <input type="checkbox" checked={on} onChange={(ev) => onChange(ev.target.checked)} className="h-4 w-4 accent-[var(--color-fg)]" />
    </label>
  );
}

interface Section { key: string; label: string | null; plays: Play[] }
interface RowProps { fmt: OddsFormat; showFair: boolean; stakeOf: (pl: Play) => { amt: number; atd: boolean }; toOpp: (pl: Play) => EdgeOpp; selected: string | null; onSelect: (pl: Play) => void }

function PlaySection({ s, ...row }: { s: Section } & RowProps) {
  return (
    <section className="mb-6" aria-label={s.label ?? "Plays"}>
      {s.label && (
        <h2 className="mb-1 flex items-baseline gap-2 text-[17px] font-bold tracking-[-0.015em] text-strong">
          {s.label}<span className="text-[13px] font-normal tracking-normal text-dim">{plural(s.plays.length, "play")} · {money(s.plays.reduce((t, pl) => t + row.stakeOf(pl).amt, 0))}</span>
        </h2>
      )}
      <ul>{s.plays.map((pl) => <PlayRow key={playKey(pl)} pl={pl} {...row} />)}</ul>
    </section>
  );
}

/** One play: photo, bet, edge, best price, stake, Pick. Clicking the row shows the player's details. */
function PlayRow({ pl, fmt, showFair, stakeOf, toOpp, selected, onSelect }: { pl: Play } & RowProps) {
  const { e } = pl;
  const [top, next] = pl.books;
  const st = stakeOf(pl);
  const alt = e.prop.alt || pl.line !== e.line;
  const fair = formatOdds(probToAmerican(pl.p), fmt);
  return (
    <li onClick={() => onSelect(pl)}
      className={cx("-mx-3 grid cursor-pointer grid-cols-[46px_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1.5 border-t border-line px-3 py-3 @[640px]:grid-cols-[46px_minmax(0,1fr)_84px_160px_44px_96px] @[900px]:grid-cols-[46px_minmax(0,1fr)_92px_170px_52px_98px]",
        selected === playKey(pl) ? "rounded-xl bg-panel" : "hover:bg-panel/60")}>
      <span className="flex rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${e.team.color}` }}><Headshot name={e.player.name} color={e.team.color} size={42} src={e.player.headshot} /></span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2">
          <button className="text-left text-[16px] font-semibold leading-snug tracking-[-0.01em] text-strong">{betText(pl)}</button>
          {alt && <span className="whitespace-nowrap text-[12px] font-medium text-warn" title="Alt line">Alt{pl.main != null ? `, main ${pl.main}` : ""}</span>}
        </div>
        <div className="text-[13px] leading-snug text-muted">
          <span className="text-fg">{e.player.name}</span> · {e.player.pos ? `${e.player.pos} ` : ""}{e.team.abbr} {e.game.homeId === e.team.id ? "vs" : "at"} {e.opp.abbr}
          <span className="hidden text-dim @[520px]:inline"> · <span className="whitespace-nowrap">{when(e.game.start)}</span></span>
          {e.projection != null && !e.market.binary && <span className="hidden text-dim @[900px]:inline"> · Proj {e.projection.toFixed(1)}</span>}
        </div>
        {e.game.sport === "NFL" && <ModelChips name={e.player.name} team={e.team.abbr} pos={e.player.pos} opp={e.opp.abbr} className="mt-0.5" />}
      </div>
      <div className={cx("text-right text-[20px] font-bold tabular-nums tracking-[-0.02em]", showFair ? "text-strong" : edgeCls(pl.edge))} title={showFair ? `${formatPct(pl.edge)} edge` : `Fair ${fair}`}>
        {showFair ? fair : formatPct(pl.edge, 1)}
      </div>
      <div className="col-start-2 min-w-0 @[640px]:col-start-auto" title={pl.books.map((b) => `${b.book} ${formatOdds(b.odds, fmt)}`).join(", ")}>
        <div className="flex items-center gap-2">
          <b className="text-[17px] font-bold tabular-nums text-strong">{formatOdds(top.odds, fmt)}</b>
          <BookBadge book={top.book} size="sm" className="text-[13px]! text-fg" />
        </div>
        {next && <div className="truncate text-[12px] text-dim">next {formatOdds(next.odds, fmt)} <BookBadge book={next.book} size="xs" className="align-middle text-[12px]!" /></div>}
      </div>
      <div className="hidden text-right text-[14px] font-semibold tabular-nums text-muted @[640px]:block" title={st.atd ? "From your Anytime TD stake table" : "1 unit"}>{money(st.amt)}</div>
      <div className="flex items-center justify-end gap-1.5" onClick={(ev) => ev.stopPropagation()}>
        <PickButton o={toOpp(pl)} compact /><PlacedToggle k={placedKey(e.prop.id, pl.side, pl.line)} />
      </div>
    </li>
  );
}

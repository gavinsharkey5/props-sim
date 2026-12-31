"use client";
import { SortTh, oddsKey, useSort, type SortVal } from "@/components/sortable";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clv, gameLogHref, gameOf, kindOf, scratchHit, summarizePaper, ALT_MAX_ODDS, ATD_FLOOR, DEFENSE_FLOOR, PAPER_FLOOR, STAKE, STAR_MAX_ODDS, stakeFor, type PaperBet, type PaperSummary } from "@/lib/paper/types";
import { REPLAY_MAX_EDGE, isPast, restake, unpackReplay, winRates } from "@/lib/paper/replay";
import { BookBadge, CHIP, TINTS, TeamMark, cx } from "@/components/ui";
import FitRow from "@/components/FitRow";
import { espnHeadshot } from "@/lib/headshot";
import { PlayerPic, TAB_BAR, tabCls } from "@/components/plays/common";
import { MARKET_BY_KEY } from "@/lib/markets";
import { IChevronDown } from "@/components/icons";
import { teamByAbbr } from "@/lib/teams";
import { useSportData } from "@/store/data";
import { useApp } from "@/store/app";
import type { Team } from "@/lib/types";
import { SportTitleLogo } from "@/components/shell/nav";

type Kind = "main" | "alt" | "star" | "ladder"; // "alt" = every bet the site picks, NBA double-doubles and triple-doubles included
const tabOf = (b: PaperBet): Kind => { const k = kindOf(b); return k === "doubles" ? "alt" : k; };
/** The page tabs: every bet together, or one type. */
const TABS = [["all", "All"], ["main", "Main Lines"], ["alt", "Alternates"], ["star", "Star Ladders"], ["ladder", "My Ladders"]] as const;
type Tab = (typeof TABS)[number][0];
const TAG: Record<Kind, string> = { main: "Main", alt: "Alt", star: "Star", ladder: "Mine" }; // beside each bet on All
const PAGE = 50; // bets shown before "Show more"
const FLOOR = Math.round(PAPER_FLOOR * 100), DEF = Math.round(DEFENSE_FLOOR * 100);
const am = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const zero = (x: number, d: number) => Number(x.toFixed(d)) === 0; // rounds to 0, so no sign and no color
const pct = (x: number | null, d = 1) => (x == null ? "—" : zero(x * 100, d) ? `${(0).toFixed(d)}%` : `${x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%`);
const money = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}$${Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dollars = (x: number) => (Number.isInteger(x) ? `${x}` : x.toFixed(2)); // 25, 12.50
const tone = (x: number | null) => (x == null ? "text-dim" : zero(x * 100, 1) ? "text-fg" : x > 0 ? "text-pos" : "text-neg");
const day = (b: PaperBet) => new Date(`${b.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dateText = (date: string) => date.slice(5).split("-").map(Number).join("/"); // 2026-10-29 -> 10/29
const BUCKETS: [string, number, number][] = [["25–30%", 0.25, 0.3], ["30–40%", 0.3, 0.4], ["40–60%", 0.4, 0.6], ["60%+", 0.6, Infinity]];
const LOW: [string, number, number] = ["Under 25%", -Infinity, 0.25];
const NBA_LOW: [string, number, number] = ["Under 20%", -Infinity, 0.2], DEF_BUCKET: [string, number, number] = ["20–25%", 0.2, 0.25]; // NBA defense bets start at 20%

/* ---------- wording for one bet ---------- */
const DOUBLES: Record<string, string> = { dd: "Double-Double", td: "Triple-Double" };
const DOUBLE_NAMES = Object.values(DOUBLES);
const isDouble = (b: PaperBet) => kindOf(b) === "doubles";
const isAtd = (b: PaperBet) => b.market === "anytime_td";
const pickText = (b: PaperBet) => (isAtd(b) ? "Anytime TD" : isDouble(b) ? DOUBLES[b.market] ?? b.market.toUpperCase() : `${b.side === "over" ? "Over" : "Under"} ${b.line}`);
/** Today's name for the market, so bets saved under an older name ("Pts+Ast") group with new ones ("PA"). */
const nameOf = (b: PaperBet) => MARKET_BY_KEY[b.market]?.label ?? b.label ?? b.market;
const marketText = (b: PaperBet) => (isDouble(b) || isAtd(b) ? (b.side === "over" ? "Yes" : "No") : nameOf(b));
const marketOf = (b: PaperBet) => (isDouble(b) ? DOUBLES[b.market] : null) ?? nameOf(b); // its row in the By Market table
const projText = (b: PaperBet) => (isAtd(b) ? "—" : isDouble(b) ? [b.proj.pts, b.proj.reb, b.proj.ast].map((x) => (x == null ? "–" : x.toFixed(2))).join(" / ") : b.proj.mean != null ? b.proj.mean.toFixed(2) : "—");
const actualText = (b: PaperBet) => (b.status === "open" ? "—" : b.status === "void" ? "Did not play" : isDouble(b) ? `${b.result?.pts ?? 0} / ${b.result?.reb ?? 0} / ${b.result?.ast ?? 0}` : isAtd(b) && b.actual != null ? `${b.actual} TD${b.actual === 1 ? "" : "s"}` : `${b.actual ?? "—"}`);

/** Names the teammates who made the projection wrong: out when he was counted on, or starting when he wasn't. */
function ScratchTag({ b }: { b: PaperBet }) {
  return ([["Scratch", b.scratched, "was projected to play and didn't"], ["Started", b.surprise, "started but was projected like a bench player"]] as const).map(([l, who, why]) => who?.length ? (
    <span key={l} title={`${who.join(", ")} ${why}, so this bet was priced wrong.`} className="mt-1 block w-fit max-w-56 truncate rounded bg-warn/20 px-1.5 py-0.5 text-[11.5px] font-semibold text-warn">{l}: {who.join(", ")}</span>
  ) : null);
}

/** Profit or loss once graded; until then, where the bet stands. */
function Result({ b }: { b: PaperBet }) {
  if (b.status === "won" || b.status === "lost") return <span className={cx(CHIP, "min-w-[76px]", TINTS[b.status === "won" ? 1 : 3])}>{money(b.profit ?? 0)}</span>;
  return <span className="text-[13px] text-muted">{b.status === "void" ? "Void" : b.status === "push" ? "Push" : new Date(b.start) > new Date() ? "Not started" : "In progress"}</span>;
}

function Stat({ label, value, cls, sub }: { label: string; value: string; cls?: string; sub?: string }) {
  return (
    <div>
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cx("mt-0.5 text-[24px] font-bold leading-tight tracking-[-0.02em] tabular-nums", cls ?? "text-strong")}>{value}</div>
      {sub && <div className="mt-0.5 text-[12.5px] text-dim">{sub}</div>}
    </div>
  );
}

/** `main`: the page's top tabs, in the same filled bar as Plays. On phones their counts are hidden and the padding is smaller, so the long row stays readable. */
function Tabs<K extends string>({ label, value, items, onPick, main }: { main?: boolean; label: string; value: K; items: readonly (readonly [K, string, number?])[]; onPick: (k: K) => void }) {
  return (
    <div role="tablist" aria-label={label} className={cx("flex", main ? TAB_BAR : "gap-1")}>
      {items.map(([k, l, n]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onPick(k)} className={main ? cx(tabCls(value === k), "max-sm:px-2", value !== k && "text-fg!") : cx("h-9 whitespace-nowrap rounded-lg px-3 text-[14px] font-semibold", value === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>
          {l}{n != null && <span className={cx("ml-1.5 text-[12.5px] font-medium text-dim", main && "max-sm:hidden")}>{n}</span>}
        </button>
      ))}
    </div>
  );
}

/** A small menu in the filter row; tinted while it narrows anything. */
function Pick<K extends string>({ label, value, items, on, title, onPick }: { label: string; value: K; items: readonly (readonly [K, string, number?])[]; on: boolean; title?: string; onPick: (k: K) => void }) {
  return (
    <label title={title} className={cx("inline-flex h-9 max-w-full items-center gap-1.5 rounded-lg px-3 text-[13px] text-muted", on ? "bg-accent/15" : "bg-panel")}>
      <span className="whitespace-nowrap">{label}</span>
      <select value={value} onChange={(ev) => onPick(ev.target.value as K)} className={cx("min-w-0 bg-transparent font-semibold outline-none", on ? "text-accent" : "text-fg")}>
        {items.map(([k, l, n]) => <option key={k} value={k}>{l}{n != null && ` (${n})`}</option>)}
      </select>
    </label>
  );
}

/** Like Pick, for games: a browser menu can't show logos, so this one draws its own list. */
function GamePick({ value, items, total, mark, onPick }: { value: string | null; items: [string, number][]; total: number; mark: (game: string, size: number) => ReactNode; onPick: (g: string | null) => void }) {
  const [open, setOpen] = useState<"left" | "right" | null>(null); // the side it lines up with, so it stays on the screen
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(null); button.current?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const toggle = () => setOpen(open ? null : (box.current?.getBoundingClientRect().left ?? 0) + 200 > window.innerWidth ? "right" : "left");
  const n = items.find(([g]) => g === value)?.[1] ?? total;
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-haspopup="true" aria-expanded={!!open} onClick={toggle} title="Games on the day you picked" className={cx("inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] text-muted", value ? "bg-accent/15" : "bg-panel")}>
        Game
        <span className={cx("inline-flex items-center gap-1.5 font-semibold", value ? "text-accent" : "text-fg")}>{value ? mark(value, 20) : "All"} ({n})</span>
        <IChevronDown className={cx("size-3.5 shrink-0", value && "text-accent")} />
      </button>
      {open && (
        <div role="group" aria-label="Games" className={cx("absolute top-full z-30 mt-1.5 max-h-80 w-[184px] overflow-y-auto rounded-xl border border-line-2 bg-panel p-1 shadow-xl", open === "right" ? "right-0" : "left-0")}>
          {([[null, total], ...items] as [string | null, number][]).map(([g, x]) => (
            <button key={g ?? ""} type="button" aria-pressed={value === g} onClick={() => { onPick(g); setOpen(null); button.current?.focus(); }} className={cx("flex h-10 w-full items-center justify-between rounded-lg px-3 text-[13px] font-semibold", value === g ? "bg-panel-2 text-accent" : "text-fg hover:bg-panel-2")}>
              {g ? mark(g, 24) : "All games"}<span className="font-medium tabular-nums text-muted">{x}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const CLV_HELP = "Closing line value: how much better the logged price was than the last price before the start";
const SPLIT_COLS: [string, string, (x: [string, PaperSummary]) => SortVal, string?][] = [
  ["k", "", (x) => x[0]], ["bets", "Bets", (x) => x[1].bets], ["rec", "Record", (x) => x[1].won - x[1].lost], ["profit", "Profit", (x) => x[1].profit],
  ["roi", "ROI", (x) => x[1].roi], ["clv", "CLV", (x) => x[1].avgClv, CLV_HELP], ["staked", "Staked", (x) => x[1].staked], ["edge", "Avg Edge", (x) => x[1].avgEdge],
];
const MARKET_COLS = ["k", "rec", "profit", "roi"];
const TOP = 5; // markets shown before "Show all"
/** Profit by market, always under the totals: best first, the top few until opened. Clicking a row filters the page; clicking it again clears it. */
function MarketTable({ rows: raw, picked, onPick }: { rows: [string, PaperSummary][]; picked: string | null; onPick: (k: string | null) => void }) {
  const cols = SPLIT_COLS.filter(([k]) => MARKET_COLS.includes(k));
  const { sorted, props } = useSort(raw, Object.fromEntries(cols.map(([k, , g]) => [k, g])), ["k"], { key: "profit", dir: -1 });
  const [open, setOpen] = useState(false);
  const [shut, setShut] = useState(false); // collapsed to its heading; remembered on this device
  useEffect(() => { try { setShut(localStorage.getItem("propsim-paper-markets") === "shut"); } catch { /* storage blocked */ } }, []);
  const toggle = () => { setShut(!shut); try { localStorage.setItem("propsim-paper-markets", shut ? "open" : "shut"); } catch { /* ignore */ } };
  const rows = open ? sorted : sorted.filter(([k], i) => i < TOP || k === picked); // the picked market always shows
  const td = "border-t border-line/60 px-1.5 py-2 text-right last:pr-4 sm:px-2 sm:last:pr-5";
  return (
    <div className="overflow-hidden rounded-xl bg-panel">
      <button type="button" aria-expanded={!shut} onClick={toggle} className="flex h-11 w-full items-center justify-between px-4 text-[14px] font-semibold text-strong hover:bg-panel-2 sm:px-5">
        Profit by Market
        <svg aria-hidden viewBox="0 0 24 24" className={cx("size-4 text-muted transition-transform", !shut && "rotate-180")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {!shut && <><table className="w-full border-separate border-spacing-0 text-[12.5px] tabular-nums sm:table-fixed sm:text-[13.5px]">
        <thead className="text-[12.5px] text-muted">
          <tr>{cols.map(([k, h], i) => <SortTh key={k} quiet label={h || "Market"} {...props(k)} align={i ? "right" : "left"} className={cx("whitespace-nowrap px-1.5 pb-2 pt-1 font-medium last:pr-4 sm:px-2 sm:last:pr-5", i ? "text-right" : "pl-4 text-left sm:w-[32%] sm:pl-5")} />)}</tr>
        </thead>
        <tbody>
          {rows.map(([k, s]) => (
            <tr key={k} onClick={() => onPick(picked === k ? null : k)} className={cx("cursor-pointer", picked === k ? "bg-panel-2" : "hover:bg-panel-2")}>
              <td className="w-full max-w-0 truncate border-t border-line/60 py-2 pl-4 pr-1.5 font-semibold text-strong sm:pl-5">
                <button type="button" aria-pressed={picked === k} title={picked === k ? "Show every market" : `Show ${k} bets`} className={cx("max-w-full truncate text-left", picked === k && "text-accent")}>{k}</button>
              </td>
              <td className={cx(td, "whitespace-nowrap")} title={`${s.bets} bets${s.voided ? `, ${s.voided} void or push` : ""}`}>{s.won}–{s.lost}</td>
              <td className={cx(td, "whitespace-nowrap font-semibold", tone(s.profit))}>{money(s.profit)}</td>
              <td className={cx(td, "font-semibold", tone(s.roi))}>{pct(s.roi)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {raw.length > TOP && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="h-10 w-full border-t border-line/60 text-[13px] font-semibold text-muted hover:text-fg">{open ? `Show top ${TOP}` : `Show all ${raw.length} markets`}</button>}</>}
    </div>
  );
}

/** Results by category. Clicking a row opens its bets. */
function SplitTable({ first, rows: raw, picked, onPick, text = (k) => k }: { text?: (k: string) => string; first: string; rows: [string, PaperSummary][]; picked: string | null; onPick: (k: string) => void }) {
  const { sorted: rows, props } = useSort(raw, Object.fromEntries(SPLIT_COLS.map(([k, , g]) => [k, g])), ["k"]);
  const td = "border-t border-line/60 px-2 py-2.5 text-center";
  const pin = "sticky left-0 pl-4 !text-left"; // stays put when the table scrolls sideways
  return (
      <div className="mt-3 overflow-x-auto rounded-xl bg-panel">
        <table className="w-full min-w-[600px] border-separate border-spacing-0 text-[13.5px] tabular-nums">
          <thead className="text-[12.5px] text-muted">
            <tr>{SPLIT_COLS.map(([k, h, , help], i) => <SortTh key={k} quiet label={h || first} title={help} {...props(k)} align={i ? "center" : "left"} className={cx("whitespace-nowrap px-2 pb-2 pt-3 text-center font-medium", !i && cx(pin, "bg-panel"))} />)}</tr>
          </thead>
          <tbody>
            {rows.map(([k, s]) => (
              <tr key={k} onClick={() => onPick(k)} className={cx("group cursor-pointer", picked === k ? "bg-panel-2" : "hover:bg-panel-2")}>
                <td className={cx(td, pin, "whitespace-nowrap font-semibold text-strong group-hover:bg-panel-2", picked === k ? "bg-panel-2" : "bg-panel")}>
                  <button type="button" aria-pressed={picked === k} title={`Show ${text(k)} bets`} className={cx("text-left", picked === k && "text-accent")}>{text(k)}</button>
                </td>
                <td className={td}>{s.bets}</td>
                <td className={cx(td, "whitespace-nowrap")} title={s.voided ? `${s.voided} void or push` : undefined}>{s.won}–{s.lost}</td>
                <td className={cx(td, "font-semibold", tone(s.profit))}>{money(s.profit)}</td>
                <td className={cx(td, "font-semibold", tone(s.roi))}>{pct(s.roi)}</td>
                <td className={cx(td, tone(s.avgClv))}>{pct(s.avgClv)}</td>
                <td className={cx(td, "text-muted")}>${s.staked.toLocaleString("en-US", { maximumFractionDigits: 0 })}</td>
                <td className={cx(td, "text-muted")}>{pct(s.avgEdge)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
  );
}

export default function PaperPage() {
  const [bets, setBets] = useState<PaperBet[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [filter, setFilter] = useState<"all" | "open" | "settled">("all");
  const [kind, setKind] = useState<Tab>("alt");
  // Follows the sidebar's sport switch; CFB has no paper trades, so it shows NBA.
  const appSport = useApp((st) => st.sport);
  const sport: "NBA" | "NFL" = appSport === "NFL" ? "NFL" : "NBA";
  useEffect(() => { try { const k = localStorage.getItem("propsim-paper-kind"); if (k === "all" || k === "ladder" || k === "main" || k === "star") setKind(k); } catch { /* storage blocked */ } }, []);
  const [scratchPick, setScratch] = useState<"all" | "hide" | "only">("all");
  const pickKind = (k: Tab) => { setKind(k); try { localStorage.setItem("propsim-paper-kind", k); } catch { /* ignore */ } };
  const load = () => fetch("/api/paper", { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => { setEnabled(d.enabled !== false); setBets(d.bets ?? []); }).catch(() => setBets((b) => b ?? [])); // a failed reload keeps the bets already shown
  const [outdated, setOutdated] = useState<Record<string, string[]>>({}); // NBA teams waiting for a newer projection file
  // the saved bets show right away; a run can take up to a minute, so they load again once it is done
  useEffect(() => { const first = load(); void fetch("/api/paper/run", { cache: "no-store" }).then((r) => r.json()).then((d) => setOutdated(d?.NBA?.outdated ?? {})).catch(() => null).then(() => first).then(load); }, []);

  // past games run afterward from saved odds; they stay in their own files, apart from the live record
  const [past, setPast] = useState<Partial<Record<"NBA" | "NFL", PaperBet[] | "failed">>>({});
  useEffect(() => {
    if (past[sport]) return;
    let on = true;
    fetch(`/api/paper/replay?sport=${sport}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => restake(unpackReplay(d, sport), sport)).catch(() => "failed" as const).then((d) => { if (on) setPast((x) => ({ ...x, [sport]: d })); });
    return () => { on = false; };
  }, [sport, past]);
  const [from, setFrom] = useState<"both" | "live" | "past">("both");
  const pastBets = past[sport];
  const source = useMemo(() => {
    const live = (bets ?? []).filter((b) => (b.sport ?? "NBA") === sport), old = Array.isArray(pastBets) ? pastBets : [];
    return { live, old, shown: from === "live" ? live : from === "past" ? [...live.filter((b) => tabOf(b) === "ladder"), ...old] : [...live, ...old] }; // My Ladders has no past bets
  }, [bets, pastBets, sport, from]);

  const inTab = (b: PaperBet, k: Tab) => (k === "all" ? from !== "past" || isPast(b) : tabOf(b) === k); // All + Past Only leaves out My Ladders, which are always live
  const every = useMemo(() => source.shown.filter((b) => inTab(b, kind)).sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start) || (kind === "ladder" || kind === "star" ? a.player.localeCompare(b.player) || a.market.localeCompare(b.market) || (a.line ?? 0) - (b.line ?? 0) : b.edge - a.edge)), [source, kind, from]); // eslint-disable-line react-hooks/exhaustive-deps
  const hit = useMemo(() => every.filter(scratchHit).length, [every]);
  const scratch = hit ? scratchPick : "all"; // nothing to filter, so the control is hidden
  const all = useMemo(() => (scratch === "all" ? every : every.filter((b) => scratchHit(b) === (scratch === "only"))), [every, scratch]);
  // double-doubles and triple-doubles first, then the rest by name
  const markets = useMemo(() => {
    const has = new Set(all.map(marketOf));
    return [...DOUBLE_NAMES.filter((l) => has.has(l)), ...Array.from(has).filter((l) => !DOUBLE_NAMES.includes(l)).sort()];
  }, [all]);
  const defNote = sport === "NBA" ? ` (${DEF}%+ on defense)` : "";
  const low = kind === "all" || kind === "ladder" || (kind === "main" && sport === "NFL");
  const buckets = sport === "NBA" ? [...(low ? [NBA_LOW] : []), DEF_BUCKET, ...BUCKETS] : low ? [LOW, ...BUCKETS] : BUCKETS; // your own rungs and Anytime TDs can be under the floor
  // Market, Edge, Day and Game narrow everything on the page; Status only the bets list
  const [view, setView] = useState<"bets" | "type" | "edge" | "day">("bets");
  const shownView = view === "type" && kind !== "all" ? "bets" : view; // By Type is only on All
  const [marketPick, setMarket] = useState<string | null>(null);
  const [edge, setEdge] = useState<string | null>(null);
  const [dayPick, setDay] = useState<string | null>(null); // YYYY-MM-DD
  const [gamePick, setGame] = useState<string | null>(null); // "HOU vs LAL", within the picked day
  const pickDay = (d: string | null) => { setDay(d); setGame(null); };
  const clear = () => { setMarket(null); setEdge(null); pickDay(null); };
  useEffect(clear, [sport, kind]);
  const market = marketPick && markets.includes(marketPick) ? marketPick : null; // its bets can drop out with the Late Scratches menu
  const inBucket = (b: PaperBet, [, lo, hi]: [string, number, number]) => b.edge >= lo && b.edge < hi;
  const bucket = buckets.find(([l]) => l === edge);
  const onDate = dayPick && all.some((b) => b.date === dayPick) ? dayPick : null; // its bets can drop out with the Show menu
  const game = onDate && gamePick && all.some((b) => b.date === onDate && gameOf(b) === gamePick) ? gamePick : null;
  const okMarket = (b: PaperBet) => !market || marketOf(b) === market, okEdge = (b: PaperBet) => !bucket || inBucket(b, bucket), okDay = (b: PaperBet) => !onDate || (b.date === onDate && (!game || gameOf(b) === game));
  const inEdge = all.filter((b) => okEdge(b) && okDay(b));
  const inMarket = all.filter((b) => okMarket(b) && okDay(b));
  const anyDay = all.filter((b) => okMarket(b) && okEdge(b));
  const picked = inEdge.filter(okMarket);
  const total = summarizePaper(picked);
  // each table keeps the other filters, so its rows match the bets they open
  const byMarket = markets.map((l) => [l, summarizePaper(inEdge.filter((b) => marketOf(b) === l))] as [string, PaperSummary]).filter(([, x]) => x.bets > 0);
  const byType = TABS.slice(1).map(([k, l]) => [l, summarizePaper(picked.filter((b) => tabOf(b) === k))] as [string, PaperSummary]).filter(([, x]) => x.bets > 0);
  const byEdge = buckets.map((k) => [k[0], summarizePaper(inMarket.filter((b) => inBucket(b, k)))] as [string, PaperSummary]);
  const dates = new Map<string, PaperBet[]>(onDate ? [[onDate, []]] : []); // the picked date stays listed even at 0 bets
  for (const b of anyDay) { const d = dates.get(b.date); if (d) d.push(b); else dates.set(b.date, [b]); }
  const byDay = [...dates].sort(([a], [b]) => b.localeCompare(a)).map(([d, x]) => [d, summarizePaper(x)] as [string, PaperSummary]); // newest first
  const games = new Map<string, number>(game ? [[game, 0]] : []); // that day's games; the picked one stays listed even at 0 bets
  for (const b of anyDay) if (b.date === onDate) games.set(gameOf(b), (games.get(gameOf(b)) ?? 0) + 1);
  const byGame = [...games].sort(([a], [b]) => a.localeCompare(b));
  const wins = winRates(picked);
  const openCount = picked.filter((b) => b.status === "open").length;
  const filtered = picked.filter((b) => filter === "all" || (filter === "open" ? b.status === "open" : b.status !== "open"));
  const betSort = useSort(filtered, {
    date: (b) => b.date, player: (b) => b.player, bet: (b) => b.line, book: (b) => b.book, odds: (b) => oddsKey(b.odds), stake: (b) => b.stake, prob: (b) => b.prob, edge: (b) => b.edge,
    close: (b) => oddsKey(b.close?.odds), clv: (b) => clv(b), proj: (b) => b.proj.mean ?? b.proj.pts, actual: (b) => (typeof b.actual === "number" ? b.actual : b.result?.pts),
    pl: (b) => (b.status === "won" || b.status === "lost" ? b.profit ?? 0 : null),
  }, ["player", "book"]);
  const shown = betSort.sorted;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [sport, kind, filter, scratch, market, edge, onDate, game, from]);

  // photos come from the current slate, else from ESPN by player id; initials when there is no photo
  const { slate } = useSportData(sport);
  const teams = useMemo(() => new Map(Object.values(slate?.teams ?? {}).map((t) => [t.abbr, t])), [slate]);
  const teamFor = (abbr: string): Team | undefined => { const t = teams.get(abbr); return t?.logo ? t : teamByAbbr(sport, abbr) ?? t; };
  const teamOf = (b: PaperBet) => teamFor(b.team);
  const versus = (b: PaperBet) => <>vs {teamFor(b.opp) ? <TeamMark team={teamFor(b.opp)} size={16} /> : b.opp}</>;
  const gameMark = (g: string, size: number) => { const [a, b] = g.split(" vs ").map((t) => (teamFor(t) ? <TeamMark key={t} team={teamFor(t)} size={size} /> : t)); return <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{a}<span className="font-normal text-dim">vs</span>{b}</span>; };
  const photo = (b: PaperBet, size: number) => <PlayerPic name={b.player} team={teamOf(b)} src={slate?.players[b.playerId]?.headshot ?? espnHeadshot(b.playerId)} size={size} />;
  const nameLink = (b: PaperBet) => <Link href={gameLogHref(b)} title={`${b.player} game log`} className="hover:underline">{b.player}</Link>;
  const main = (b: PaperBet) => b.main != null && <span className="text-dim"> · main line {b.main}</span>;
  const settled = total.won + total.lost;
  const count = (k: Tab) => source.shown.filter((b) => inTab(b, k)).length;
  const loading = bets == null || (from !== "live" && kind !== "ladder" && !pastBets);
  const COLS: [string, string, string?][] = [
    ["date", "Date"], ["player", "Player"], ["bet", "Bet"], ["edge", "Edge"], ["odds", "Odds", "Price when the bet was logged"], ["book", "Book"], ["stake", "Stake", "Practice amount on this bet"], ["prob", "Our %", "Our chance of this bet winning"],
    ["close", "Close", "Last price before the start"], ["clv", "CLV", CLV_HELP], ["proj", "Projection"], ["actual", "Actual"], ["pl", "Result"],
  ];
  const left = (k: string) => k === "date" || k === "player" || k === "bet" || k === "book";

  return (
    <div className="@container mx-auto max-w-[1400px] space-y-6 pb-6 pt-2">
      {/* the tabs share a row with the title only: the description changes length with each tab, so beside it they would move */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> Paper Trades</h1>
          <FitRow className="max-sm:w-full"><Tabs main label="Bet Type" value={kind} items={TABS.map(([k, l]) => [k, l, bets && pastBets ? count(k) : undefined] as const)} onPick={pickKind} /></FitRow>
        </div>
        <div className="mt-1 text-[14px] text-muted" title={kind === "ladder" ? "Practice bets you added from the Ladders page. Only you see these. Nothing is ever placed." : "Practice bets the site logs by itself in the last hour before a game, once every injury in it is final. Nothing is ever placed."}><FitRow><span className={kind === "main" && sport === "NBA" ? "max-sm:whitespace-nowrap" : undefined}>
            {kind === "all" ? "Every practice bet: main lines, alternates and ladders" : kind === "ladder" ? "Practice rungs you added from Ladders" : kind === "star" ? `Practice star player ladders up to +${STAR_MAX_ODDS} at ${FLOOR}%+ edge${defNote}` : kind === "main" ? `Practice main lines at ${FLOOR}%+ edge${defNote}${sport === "NFL" ? `, Anytime TDs at ${ATD_FLOOR * 100}%+` : ""}` : <>Practice {sport === "NBA" && "Double-Doubles, Triple-Doubles and "}alt lines up to +{ALT_MAX_ODDS} at {FLOOR}%+ edge{defNote}</>} {kind !== "all" && <>· ${dollars(stakeFor(kind, sport))} {kind === "star" ? "a ladder" : kind === "ladder" ? "a rung" : "each"}</>}{kind === "main" && sport === "NFL" && ", TDs by your TD Allocation table"}
            {appSport === "CFB" && " · No CFB paper trades, showing NBA"}
          </span></FitRow></div>
      </div>
      {!enabled && <div className="rounded-xl bg-neg/12 px-4 py-3 text-[14px] text-neg">Storage isn&apos;t configured, so nothing can be logged.</div>}
      {sport === "NBA" && Object.keys(outdated).length > 0 && (
        <div className="rounded-xl bg-warn/15 px-4 py-3 text-[14px] text-warn">
          Upload new projections. Ruled in since your last upload: {Object.entries(outdated).map(([t, who]) => `${who.join(", ")} (${t})`).join("; ")}. No new bets on {Object.keys(outdated).length > 1 ? "these teams" : "this team"} until then.
        </div>
      )}
      {pastBets === "failed" && kind !== "ladder" && from !== "live" && <div className="rounded-xl bg-warn/15 px-4 py-3 text-[14px] text-warn">Past bets didn&apos;t load, so only live bets are shown. Refresh the page to try again.</div>}
      {loading ? <div className="text-muted">Loading…</div> : (
        <>
          <div className="rounded-xl bg-panel px-5 py-4">
            {(market || edge || onDate) && (
              <div className="mb-3 flex items-center gap-3 text-[14px]">
                <span className="inline-flex flex-wrap items-center gap-x-1.5 font-semibold text-accent">{[market, edge && `${edge} Edge`, onDate && dateText(onDate)].filter(Boolean).join(" · ")}{game && <> · {gameMark(game, 20)}</>}</span>
                <button type="button" onClick={clear} className="text-[13px] font-semibold text-muted hover:text-fg">Clear</button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 @[760px]:grid-cols-5">
              <Stat label="Profit" value={money(total.profit)} cls={tone(total.profit)} sub={`$${total.staked.toLocaleString("en-US", { maximumFractionDigits: 0 })} staked`} />
              <Stat label="ROI" value={pct(total.roi)} cls={tone(total.roi)} sub="profit ÷ staked" />
              <Stat label="Average CLV" value={pct(total.avgClv)} cls={tone(total.avgClv)} sub={from === "live" || kind === "ladder" ? "vs last price before start" : "live bets only"} />
              <Stat label="Record" value={`${total.won}–${total.lost}`} sub={wins ? `${(wins.won * 100).toFixed(0)}%, expected ${(wins.expected * 100).toFixed(0)}%` : undefined} />
              <Stat label="Bets" value={`${total.bets}`} sub={[total.open ? `${total.open} open` : "", total.voided ? `${total.voided} void or push` : ""].filter(Boolean).join(" · ") || "0 open"} />
            </div>
            {total.bets > 0 && settled < 200 && (
              <p className="mt-4 border-t border-line/60 pt-3 text-[13px] text-muted">Only {settled} settled so far. ROI needs about 200 to mean much. CLV starts to tell you something after about 50.</p>
            )}
          </div>

          {byMarket.length > 1 && <MarketTable rows={byMarket} picked={market} onPick={setMarket} />}

          <section>
            {all.length > 0 && <FitRow><Tabs label="View" value={shownView} items={[["bets", "Bets"], ...(kind === "all" ? [["type", "By Type"]] as const : []), ["edge", "By Edge"], ["day", "By Day"]]} onPick={setView} /></FitRow>}
            {(every.length > 0 || kind !== "ladder") && (
              <div className="mt-3 flex flex-wrap gap-2">
                {kind !== "ladder" && <Pick label="Show" value={from} on={from !== "both"} onPick={setFrom} items={[["both", "Live + Past"], ["live", "Live Only", source.live.filter((b) => kind === "all" || tabOf(b) === kind).length], ["past", "Past Only", source.old.filter((b) => kind === "all" || tabOf(b) === kind).length]]} title="Live bets were logged before each game. Past bets were worked out afterward, from saved odds and the projections made before each game." />}
                {markets.length > 1 && <Pick label="Market" value={market ?? ""} on={!!market} onPick={(k) => setMarket(k || null)} items={[["", "All", inEdge.length], ...markets.map((l) => [l, l, inEdge.filter((b) => marketOf(b) === l).length] as const)]} />}
                {every.length > 0 && <Pick label="Edge" value={edge ?? ""} on={!!edge} onPick={(k) => setEdge(k || null)} items={[["", "All", inMarket.length], ...byEdge.map(([l, x]) => [l, l, x.bets] as const)]} />}
                {every.length > 0 && <Pick label="Day" value={onDate ?? ""} on={!!onDate} onPick={(k) => pickDay(k || null)} items={[["", "All", anyDay.length], ...byDay.map(([d, x]) => [d, dateText(d), x.bets] as const)]} title="The day the game was played, Eastern time" />}
                {onDate && <GamePick value={game} items={byGame} total={byGame.reduce((n, [, x]) => n + x, 0)} mark={gameMark} onPick={setGame} />}
                {shownView === "bets" && every.length > 0 && <Pick label="Status" value={filter} on={filter !== "all"} onPick={setFilter} items={[["all", "All", picked.length], ["open", "Open", openCount], ["settled", "Settled", picked.length - openCount]]} />}
                {hit > 0 && <Pick label="Late Scratches" value={scratch} on={scratch !== "all"} onPick={setScratch} items={[["all", "Include"], ["hide", "Leave Out"], ["only", "Only These", hit]]} title="Bets priced for the wrong lineup. NFL: a starter ahead of him at his position was out. NBA: a teammate was out, or started unexpectedly. This changes every number on this page; nothing is deleted." />}
              </div>
            )}
            {shownView === "type" && all.length > 0 ? <SplitTable first="Type" rows={byType} picked={null} onPick={(l) => { pickKind(TABS.find(([, x]) => x === l)![0]); setView("bets"); }} />
            : shownView === "edge" && all.length > 0 ? <SplitTable first="Edge" rows={byEdge} picked={edge} onPick={(k) => { setEdge(k); setView("bets"); }} />
            : shownView === "day" && all.length > 0 ? <SplitTable first="Day" rows={byDay} text={dateText} picked={onDate} onPick={(k) => { pickDay(k); setView("bets"); }} />
            : shown.length === 0 ? (
              <div className="mt-2.5 rounded-xl bg-panel px-6 py-10 text-center text-[14px] text-muted">
                {every.length ? (market || edge || onDate || scratch !== "all" ? "No bets match these filters." : `No ${filter} bets right now.`) : kind === "ladder" ? <>No ladders added yet. Open <Link href="/ladders" className="font-semibold text-fg underline">Ladders</Link>, press Paper Trade on one, and pick your rungs.</> : <>No bets logged yet. They appear once projections are uploaded and {kind === "all" ? "a bet" : kind === "main" ? "a main line" : kind === "star" ? "two or more rungs on a star player's ladder" : sport === "NBA" ? "a Double-Double, Triple-Double or alt line" : "an alt line"} {kind === "star" ? "reach" : "reaches"} {FLOOR}% edge, in the last hour before a game and only after every injury in it is final.</>}
              </div>
            ) : <>
              {/* wide: one row per bet */}
              <div className="mt-2.5 hidden overflow-x-auto @[1000px]:block">
                <table className="w-full text-[14px] tabular-nums">
                  <thead className="text-[12.5px] text-dim">
                    <tr>{COLS.map(([k, h, help]) => <SortTh key={k} quiet label={h} title={help} {...betSort.props(k)} align={left(k) ? "left" : "right"} className={cx("whitespace-nowrap px-1.5 pb-2.5 font-medium", left(k) ? "text-left" : "text-right")} />)}</tr>
                  </thead>
                  <tbody>
                    {shown.slice(0, limit).map((b) => (
                      <tr key={b.id} className="border-t border-line hover:bg-panel/60">
                        <td className="whitespace-nowrap px-1.5 text-[13px] text-muted">{day(b)}{isPast(b) && <span className="block text-[11.5px] text-dim">Past</span>}</td>
                        <td className="px-1.5 py-2.5">
                          <span className="flex items-center gap-3.5">
                            {photo(b, 32)}
                            <span className="min-w-0">
                              <span className="block max-w-44 truncate font-semibold text-strong">{nameLink(b)}</span>
                              <span className="block whitespace-nowrap text-[12px] text-dim">{versus(b)}</span>
                              <ScratchTag b={b} />
                            </span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-1.5">
                          <span className="block font-semibold text-fg">{pickText(b)}</span>
                          <span className="block text-[12.5px] text-muted">{marketText(b)}{main(b)}</span>
                        </td>
                        <td className="px-1.5 text-right text-[15px] font-bold text-pos">{pct(b.edge)}</td>
                        <td className="px-1.5 text-right text-[15px] font-bold text-strong">{am(b.odds)}</td>
                        <td className="px-1.5"><BookBadge book={b.book} size="sm" className="text-muted" /></td>
                        <td className="px-1.5 text-right">${dollars(b.stake)}{kind === "all" && <span className="block text-[11.5px] text-dim">{TAG[tabOf(b)]}</span>}</td>
                        <td className="px-1.5 text-right">{(b.prob * 100).toFixed(1)}%</td>
                        <td className="px-1.5 text-right text-muted">{b.close ? am(b.close.odds) : "—"}</td>
                        <td className={cx("px-1.5 text-right", tone(clv(b)))}>{pct(clv(b))}</td>
                        <td className="whitespace-nowrap px-1.5 text-right text-muted">{projText(b)}</td>
                        <td className="whitespace-nowrap px-1.5 text-right">{actualText(b)}</td>
                        <td className="whitespace-nowrap px-1.5 text-right"><Result b={b} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* narrow: stacked, with a sort menu in place of the headings */}
              <div className="mt-2.5 @[1000px]:hidden">
                <label className="mb-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted">
                  Sort
                  <select value={betSort.sort.key ?? ""} onChange={(ev) => betSort.pick(ev.target.value || null)} className="bg-transparent font-semibold text-fg outline-none">
                    <option value="">Newest</option>
                    {COLS.filter(([k]) => ["player", "edge", "odds", "clv", "pl"].includes(k)).map(([k, h]) => <option key={k} value={k}>{h}</option>)}
                  </select>
                </label>
                <ul className="tabular-nums">
                  {shown.slice(0, limit).map((b) => (
                    <li key={b.id} className="border-t border-line py-3">
                      <div className="flex items-center gap-3.5">
                        {photo(b, 34)}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold text-strong">{nameLink(b)}</span>
                          <span className="block text-[14px] font-medium leading-snug text-fg">{isDouble(b) || isAtd(b) ? `${pickText(b)}: ${marketText(b)}` : `${pickText(b)} ${marketText(b)}`}</span>
                          <span className="block text-[12px] text-dim">{day(b)}{isPast(b) && " · Past"} · {versus(b)}{main(b)}</span>
                          <ScratchTag b={b} />
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-[16px] font-bold text-pos">{pct(b.edge)}</span>
                          <span className="flex items-center justify-end gap-1.5 text-[14px] font-semibold text-strong">{am(b.odds)}<BookBadge book={b.book} size="sm" iconOnly /></span>
                          <span className="block whitespace-nowrap text-[12.5px] text-muted">${dollars(b.stake)} {kind === "all" ? TAG[tabOf(b)] : "stake"}</span>
                        </span>
                      </div>
                      <FitRow className={cx("mt-2.5 whitespace-nowrap items-end gap-3 text-[13px]", isDouble(b) ? "flex justify-between" : "grid grid-cols-[46px_46px_1fr_1fr_auto]")}>
                        {([["Our %", `${(b.prob * 100).toFixed(1)}%`], ["CLV", pct(clv(b)), tone(clv(b))], ["Projection", projText(b)], ["Actual", actualText(b)]] as const).map(([l, v, cls]) => (
                          <span key={l}><span className="block text-[11.5px] text-dim">{l}</span><span className={cls ?? "text-fg"}>{v}</span></span>
                        ))}
                        <span className="text-right"><Result b={b} /></span>
                      </FitRow>
                    </li>
                  ))}
                </ul>
              </div>
              {shown.length > limit && (
                <button onClick={() => setLimit((l) => l + PAGE)} className="mt-2 h-10 w-full rounded-lg bg-panel text-[13px] font-semibold text-muted hover:bg-panel-2 hover:text-fg">
                  Show {Math.min(PAGE, shown.length - limit)} more · {shown.length - limit} left
                </button>
              )}
            </>}
          </section>

          <section className="max-w-[760px] text-[13px] leading-relaxed text-muted">
            <h2 className="text-[14px] font-semibold text-fg">How It Works</h2>
            <p className="mt-1">
              {kind === "all" ? "Every bet from the other tabs in one list, each at its own stake. A rung that is in both Alternates and Star Ladders is two separate bets, so it counts twice here."
                : kind === "ladder" ? "You pick these on the Ladders page, at the best price shown when you add them. Injuries aren't checked first. You can take a rung off there until its game starts."
                : kind === "star" ? `Overs above the main line at ${FLOOR}%+ edge${defNote}, up to +${STAR_MAX_ODDS}, for players on your star list, when at least two rungs on a ladder qualify. One unit covers the whole ladder, with more on the lower rungs so each pays about the same. Rungs on one player tend to win and lose together, and a rung can also be in Alternates.`
                : kind === "main" ? `Main lines are picked like the ones on Plays: the best market when a player's markets overlap, logged at the best book.${sport === "NFL" ? " Anytime TDs are Yes only. Kicking, interception and longest completion bets are left out: they can't be graded." : " First quarter bets are left out: they can't be graded."}`
                : <>Alt lines are picked like the ones on Plays: the best line for each player and market, logged at the best book.{sport === "NBA" && " Double-Doubles and Triple-Doubles are priced by our simulation, not the projection file's numbers; their Projection and Actual show points / rebounds / assists."}</>}
              {" "}The price is tracked until the start, then each bet is graded from the ESPN box score. The site checks every 15 minutes.{kind !== "ladder" && <> New bets wait until every injury in the game is final{sport === "NBA" ? ", both lineups are confirmed, and the projections are newer than the injury news and match who is playing" : ", and until the projections leave out any ruled-out starter ahead of the player at his position"}.</>}
            </p>
            {kind !== "ladder" && <p className="mt-2">Bets marked Past are finished games run through these same rules and stakes afterward, using prices from about 5 to 10 minutes before each start and the last projections made before that. Bets already in your live record aren&apos;t repeated, and edges over {REPLAY_MAX_EDGE * 100}% are left out as stray prices. Injury news from the time can&apos;t be fully rebuilt, so trust them a little less.{sport === "NBA" && ` Past defense bets used ${FLOOR}%, so the ones from ${DEF}% to ${FLOOR}% are all live, from Dec 30, 2026.`} They have one saved price, so no CLV. Live bets logged before Dec 29, 2026 keep the stakes they had then.</p>}
          </section>
        </>
      )}
    </div>
  );
}

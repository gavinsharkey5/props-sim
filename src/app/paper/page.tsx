"use client";
import { SortTh, oddsKey, useSort, type SortVal } from "@/components/sortable";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { clv, gameLogHref, kindOf, scratchHit, summarizePaper, ALT_MAX_ODDS, ATD_FLOOR, PAPER_FLOOR, STAKE, STAR_MAX_ODDS, stakeFor, type PaperBet, type PaperSummary } from "@/lib/paper/types";
import { REPLAY_MAX_EDGE, REPLAY_TYPES, replayType, unpackReplay, winRates, type ReplayType } from "@/lib/paper/replay";
import { BookBadge, CHIP, TINTS, TeamMark, cx } from "@/components/ui";
import FitRow from "@/components/FitRow";
import { PlayerPic } from "@/components/plays/common";
import { MARKET_BY_KEY } from "@/lib/markets";
import { nflTeam } from "@/components/model/common";
import { useSportData } from "@/store/data";
import { useApp } from "@/store/app";
import type { Team } from "@/lib/types";
import { SportTitleLogo } from "@/components/shell/nav";

type Kind = "main" | "alt" | "star" | "ladder" | "replay"; // "alt" = every bet the site picks, NBA double-doubles and triple-doubles included
const tabOf = (b: PaperBet): Kind => { const k = kindOf(b); return k === "doubles" ? "alt" : k; };
const PAGE = 50; // bets shown before "Show more"
const FLOOR = Math.round(PAPER_FLOOR * 100);
const am = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const zero = (x: number, d: number) => Number(x.toFixed(d)) === 0; // rounds to 0, so no sign and no color
const pct = (x: number | null, d = 1) => (x == null ? "—" : zero(x * 100, d) ? `${(0).toFixed(d)}%` : `${x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%`);
const money = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}$${Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dollars = (x: number) => (Number.isInteger(x) ? `${x}` : x.toFixed(2)); // 25, 12.50
const tone = (x: number | null) => (x == null ? "text-dim" : zero(x * 100, 1) ? "text-fg" : x > 0 ? "text-pos" : "text-neg");
const day = (b: PaperBet) => new Date(`${b.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const BUCKETS: [string, number, number][] = [["25–30%", 0.25, 0.3], ["30–40%", 0.3, 0.4], ["40–60%", 0.4, 0.6], ["60%+", 0.6, Infinity]];
const LOW: [string, number, number] = ["Under 25%", -Infinity, 0.25];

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
const projText = (b: PaperBet) => (isAtd(b) ? "—" : isDouble(b) ? [b.proj.pts, b.proj.reb, b.proj.ast].map((x) => (x == null ? "–" : x.toFixed(1))).join(" / ") : b.proj.mean != null ? b.proj.mean.toFixed(1) : "—");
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

function Tabs<K extends string>({ label, value, items, onPick }: { label: string; value: K; items: readonly (readonly [K, string, number?])[]; onPick: (k: K) => void }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1">
      {items.map(([k, l, n]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onPick(k)} className={cx("h-9 whitespace-nowrap rounded-lg px-3 text-[14px] font-semibold", value === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>
          {l}{n != null && <span className="ml-1.5 text-[12.5px] font-medium text-dim">{n}</span>}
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

const CLV_HELP = "Closing line value: how much better the logged price was than the last price before the start";
const SPLIT_COLS: [string, string, (x: [string, PaperSummary]) => SortVal, string?][] = [
  ["k", "", (x) => x[0]], ["bets", "Bets", (x) => x[1].bets], ["rec", "Record", (x) => x[1].won - x[1].lost], ["profit", "Profit", (x) => x[1].profit],
  ["roi", "ROI", (x) => x[1].roi], ["clv", "CLV", (x) => x[1].avgClv, CLV_HELP], ["staked", "Staked", (x) => x[1].staked], ["edge", "Avg Edge", (x) => x[1].avgEdge],
];
/** Results by category. Clicking a row opens its bets. */
function SplitTable({ first, rows: raw, picked, noClv, onPick }: { noClv?: boolean; first: string; rows: [string, PaperSummary][]; picked: string | null; onPick: (k: string) => void }) {
  const { sorted: rows, props } = useSort(raw, Object.fromEntries(SPLIT_COLS.map(([k, , g]) => [k, g])), ["k"]);
  const td = "border-t border-line/60 px-2 py-2.5 text-center";
  const pin = "sticky left-0 pl-4 !text-left"; // stays put when the table scrolls sideways
  return (
      <div className="mt-3 overflow-x-auto rounded-xl bg-panel">
        <table className="w-full min-w-[600px] border-separate border-spacing-0 text-[13.5px] tabular-nums">
          <thead className="text-[12.5px] text-muted">
            <tr>{SPLIT_COLS.filter(([k]) => k !== "clv" || !noClv).map(([k, h, , help], i) => <SortTh key={k} quiet label={h || first} title={help} {...props(k)} align={i ? "center" : "left"} className={cx("whitespace-nowrap px-2 pb-2 pt-3 text-center font-medium", !i && cx(pin, "bg-panel"))} />)}</tr>
          </thead>
          <tbody>
            {rows.map(([k, s]) => (
              <tr key={k} onClick={() => onPick(k)} className={cx("group cursor-pointer", picked === k ? "bg-panel-2" : "hover:bg-panel-2")}>
                <td className={cx(td, pin, "whitespace-nowrap font-semibold text-strong group-hover:bg-panel-2", picked === k ? "bg-panel-2" : "bg-panel")}>
                  <button type="button" aria-pressed={picked === k} title={`Show ${k} bets`} className={cx("text-left", picked === k && "text-accent")}>{k}</button>
                </td>
                <td className={td}>{s.bets}</td>
                <td className={cx(td, "whitespace-nowrap")} title={s.voided ? `${s.voided} void or push` : undefined}>{s.won}–{s.lost}</td>
                <td className={cx(td, "font-semibold", tone(s.profit))}>{money(s.profit)}</td>
                <td className={cx(td, "font-semibold", tone(s.roi))}>{pct(s.roi)}</td>
                {!noClv && <td className={cx(td, tone(s.avgClv))}>{pct(s.avgClv)}</td>}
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
  const [kind, setKind] = useState<Kind>("alt");
  // Follows the sidebar's sport switch; CFB has no paper trades, so it shows NBA.
  const appSport = useApp((st) => st.sport);
  const sport: "NBA" | "NFL" = appSport === "NFL" ? "NFL" : "NBA";
  useEffect(() => { try { const k = localStorage.getItem("propsim-paper-kind"); if (k === "ladder" || k === "main" || k === "star" || k === "replay") setKind(k); } catch { /* storage blocked */ } }, []);
  const [scratchPick, setScratch] = useState<"all" | "hide" | "only">("all");
  const pickKind = (k: Kind) => { setKind(k); try { localStorage.setItem("propsim-paper-kind", k); } catch { /* ignore */ } };
  const sportOf = (b: PaperBet) => b.sport ?? "NBA";
  const kinds = [["main", "Main Lines"], ["alt", "Alternates"], ["star", "Star Ladders"], ["ladder", "My Ladders"], ["replay", "Season Replay"]] as const;
  const replay = kind === "replay";
  const load = () => fetch("/api/paper", { cache: "no-store" }).then((r) => r.json()).then((d) => { setEnabled(d.enabled !== false); setBets(d.bets ?? []); }).catch(() => setBets([]));
  const [outdated, setOutdated] = useState<Record<string, string[]>>({}); // NBA teams waiting for a newer projection file
  useEffect(() => { void fetch("/api/paper/run", { cache: "no-store" }).then((r) => r.json()).then((d) => setOutdated(d?.NBA?.outdated ?? {})).catch(() => null).finally(load); }, []);

  // past games run afterward: thousands of bets, so they load only when the tab is opened
  const [past, setPast] = useState<Partial<Record<"NBA" | "NFL", PaperBet[] | "failed">>>({});
  useEffect(() => {
    if (!replay || past[sport]) return;
    let on = true;
    fetch(`/api/paper/replay?sport=${sport}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => unpackReplay(d, sport), () => "failed" as const).then((d) => { if (on) setPast((x) => ({ ...x, [sport]: d })); });
    return () => { on = false; };
  }, [replay, sport, past]);
  const [typePick, setType] = useState<ReplayType | null>(null);
  const pastBets = past[sport];
  const source = useMemo(() => (!replay ? bets ?? [] : Array.isArray(pastBets) ? pastBets.filter((b) => !typePick || replayType(b) === typePick) : []), [replay, bets, pastBets, typePick]);

  const every = useMemo(() => source.filter((b) => replay || (tabOf(b) === kind && sportOf(b) === sport)).sort((a, b) => b.start.localeCompare(a.start) || (kind === "ladder" || kind === "star" ? a.player.localeCompare(b.player) || a.market.localeCompare(b.market) || (a.line ?? 0) - (b.line ?? 0) : b.edge - a.edge)), [source, replay, kind, sport]);
  const hit = useMemo(() => every.filter(scratchHit).length, [every]);
  const scratch = hit ? scratchPick : "all"; // nothing to filter, so the control is hidden
  const all = useMemo(() => (scratch === "all" ? every : every.filter((b) => scratchHit(b) === (scratch === "only"))), [every, scratch]);
  // double-doubles and triple-doubles first, then the rest by name
  const markets = useMemo(() => {
    const has = new Set(all.map(marketOf));
    return [...DOUBLE_NAMES.filter((l) => has.has(l)), ...Array.from(has).filter((l) => !DOUBLE_NAMES.includes(l)).sort()];
  }, [all]);
  const buckets = kind === "ladder" || (replay && sport === "NFL") || (kind === "main" && sport === "NFL") ? [LOW, ...BUCKETS] : BUCKETS; // your own rungs and Anytime TDs can be under the floor
  // Market and Edge narrow everything on the page; Status only the bets list
  const [view, setView] = useState<"bets" | "type" | "market" | "edge">("bets");
  const [marketPick, setMarket] = useState<string | null>(null);
  const [edge, setEdge] = useState<string | null>(null);
  useEffect(() => { setMarket(null); setEdge(null); setType(null); setFilter("all"); setView(kind === "replay" ? "type" : "bets"); }, [sport, kind]);
  const market = marketPick && markets.includes(marketPick) ? marketPick : null; // its bets can drop out with the Late Scratches menu
  const inBucket = (b: PaperBet, [, lo, hi]: [string, number, number]) => b.edge >= lo && b.edge < hi;
  const bucket = buckets.find(([l]) => l === edge);
  const inEdge = all.filter((b) => !bucket || inBucket(b, bucket));
  const inMarket = all.filter((b) => !market || marketOf(b) === market);
  const picked = inEdge.filter((b) => !market || marketOf(b) === market);
  const total = summarizePaper(picked);
  // each table keeps the other one's filter, so its rows match the bets they open
  const byMarket = markets.map((l) => [l, summarizePaper(inEdge.filter((b) => marketOf(b) === l))] as [string, PaperSummary]).filter(([, x]) => x.bets > 0);
  const byEdge = buckets.map((k) => [k[0], summarizePaper(inMarket.filter((b) => inBucket(b, k)))] as [string, PaperSummary]);
  const byType = replay && Array.isArray(pastBets) ? REPLAY_TYPES.map((t) => [t, summarizePaper(pastBets.filter((b) => replayType(b) === t && (scratch === "all" || scratchHit(b) === (scratch === "only")) && (!market || marketOf(b) === market) && (!bucket || inBucket(b, bucket))))] as [string, PaperSummary]).filter(([, x]) => x.bets > 0) : [];
  const wins = replay ? winRates(picked) : null;
  const openCount = picked.filter((b) => b.status === "open").length;
  const filtered = picked.filter((b) => filter === "all" || (filter === "open" ? b.status === "open" : b.status !== "open"));
  const betSort = useSort(filtered, {
    date: (b) => b.date, player: (b) => b.player, bet: (b) => b.line, book: (b) => b.book, odds: (b) => oddsKey(b.odds), stake: (b) => b.stake, prob: (b) => b.prob, edge: (b) => b.edge,
    close: (b) => oddsKey(b.close?.odds), clv: (b) => clv(b), proj: (b) => b.proj.mean ?? b.proj.pts, actual: (b) => (typeof b.actual === "number" ? b.actual : b.result?.pts),
    pl: (b) => (b.status === "won" || b.status === "lost" ? b.profit ?? 0 : null),
  }, ["player", "book"]);
  const shown = betSort.sorted;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [sport, kind, filter, scratch, market, edge, typePick]);

  // photos and team colors for players in the current slate; anyone else shows initials
  const { slate } = useSportData(sport);
  const teams = useMemo(() => new Map(Object.values(slate?.teams ?? {}).map((t) => [t.abbr, t])), [slate]);
  const teamFor = (abbr: string): Team | undefined => teams.get(abbr) ?? (sport === "NFL" ? nflTeam(abbr) : undefined);
  const teamOf = (b: PaperBet) => teamFor(b.team);
  const versus = (b: PaperBet) => <>vs {teamFor(b.opp) ? <TeamMark team={teamFor(b.opp)} size={16} /> : b.opp}</>;
  const photo = (b: PaperBet, size: number) => <PlayerPic name={b.player} team={teamOf(b)} src={slate?.players[b.playerId]?.headshot} size={size} />;
  const nameLink = (b: PaperBet) => <Link href={gameLogHref(b)} title={`${b.player} game log`} className="hover:underline">{b.player}</Link>;
  const main = (b: PaperBet) => b.main != null && <span className="text-dim"> · main line {b.main}</span>;
  const settled = total.won + total.lost;
  const count = (k: Kind) => (k === "replay" ? undefined : bets ?? [])?.filter((b) => tabOf(b) === k && sportOf(b) === sport).length;
  const COLS: [string, string, string?][] = [
    ["date", "Date"], ["player", "Player"], ["bet", "Bet"], ["edge", "Edge"], ["odds", "Odds", "Price when the bet was logged"], ["book", "Book"], ["stake", "Stake", "Practice amount on this bet"], ["prob", "Our %", "Our chance of this bet winning"],
    ["close", "Close", "Last price before the start"], ["clv", "CLV", CLV_HELP], ["proj", "Projection"], ["actual", "Actual"], ["pl", "Result"],
  ].filter(([k]) => !replay || (k !== "close" && k !== "clv")) as [string, string, string?][]; // a replayed bet has one price
  const left = (k: string) => k === "date" || k === "player" || k === "bet" || k === "book";

  return (
    <div className="@container mx-auto max-w-[1400px] space-y-6 pb-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> Paper Trades</h1>
          <p className="mt-1 text-[14px] text-muted" title={replay ? "Built afterward from saved odds and the projections made before each game. Nothing was ever placed." : kind === "ladder" ? "Practice bets you added from the Ladders page. Only you see these. Nothing is ever placed." : "Practice bets the site logs by itself in the last hour before a game, once every injury in it is final. Nothing is ever placed."}>
            {replay ? <>Past games run through the Paper Trades rules, apart from your live record</> : kind === "ladder" ? "Practice rungs you added from Ladders" : kind === "star" ? `Practice star player ladders up to +${STAR_MAX_ODDS} at ${FLOOR}%+ edge` : kind === "main" ? `Practice main lines at ${FLOOR}%+ edge${sport === "NFL" ? `, Anytime TDs at ${ATD_FLOOR * 100}%+` : ""}` : <>Practice {sport === "NBA" && "Double-Doubles, Triple-Doubles and "}alt lines up to +{ALT_MAX_ODDS} at {FLOOR}%+ edge</>} · ${dollars(replay ? STAKE[sport] : stakeFor(kind, sport))} {kind === "star" ? "a ladder" : kind === "ladder" ? "a rung" : "each"}{kind === "main" && sport === "NFL" && ", TDs by your TD Allocation table"}
            {appSport === "CFB" && " · No CFB paper trades, showing NBA"}
          </p>
        </div>
        {kinds.length > 1 && <FitRow className="max-sm:w-full"><Tabs label="Bet Type" value={kind} items={kinds.map(([k, l]) => [k, l, bets ? count(k) : undefined] as const)} onPick={pickKind} /></FitRow>}
      </div>
      {!enabled && <div className="rounded-xl bg-neg/12 px-4 py-3 text-[14px] text-neg">Storage isn&apos;t configured, so nothing can be logged.</div>}
      {!replay && sport === "NBA" && Object.keys(outdated).length > 0 && (
        <div className="rounded-xl bg-warn/15 px-4 py-3 text-[14px] text-warn">
          Upload new projections. Ruled in since your last upload: {Object.entries(outdated).map(([t, who]) => `${who.join(", ")} (${t})`).join("; ")}. No new bets on {Object.keys(outdated).length > 1 ? "these teams" : "this team"} until then.
        </div>
      )}
      {replay && pastBets === "failed" ? <div className="text-muted">Season Replay didn&apos;t load. Refresh the page to try again.</div> : (replay ? !pastBets : bets == null) ? <div className="text-muted">Loading…</div> : (
        <>
          <div className="rounded-xl bg-panel px-5 py-4">
            {(market || edge || typePick) && (
              <div className="mb-3 flex items-center gap-3 text-[14px]">
                <span className="font-semibold text-accent">{[typePick, market, edge && `${edge} Edge`].filter(Boolean).join(" · ")}</span>
                <button type="button" onClick={() => { setMarket(null); setEdge(null); setType(null); }} className="text-[13px] font-semibold text-muted hover:text-fg">Clear</button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 @[760px]:grid-cols-5">
              <Stat label="Profit" value={money(total.profit)} cls={tone(total.profit)} sub={`$${total.staked.toLocaleString("en-US", { maximumFractionDigits: 0 })} staked`} />
              <Stat label="ROI" value={pct(total.roi)} cls={tone(total.roi)} sub="profit ÷ staked" />
              {replay ? <Stat label="Win Rate" value={wins ? `${(wins.won * 100).toFixed(1)}%` : "—"} sub={wins ? `we expected ${(wins.expected * 100).toFixed(1)}%` : undefined} />
                : <Stat label="Average CLV" value={pct(total.avgClv)} cls={tone(total.avgClv)} sub="vs last price before start" />}
              <Stat label="Record" value={`${total.won}–${total.lost}`} sub={total.voided ? `${total.voided} void or push` : undefined} />
              <Stat label="Bets" value={`${total.bets}`} sub={replay ? `${new Set(picked.map((b) => `${b.date}${[b.team, b.opp].sort().join()}`)).size} games` : `${total.open} open`} />
            </div>
            {total.bets > 0 && settled < 200 && (
              <p className="mt-4 border-t border-line/60 pt-3 text-[13px] text-muted">Only {settled} settled so far. ROI needs about 200 to mean much.{!replay && " CLV starts to tell you something after about 50."}</p>
            )}
          </div>

          <section>
            {all.length > 0 && <Tabs label="View" value={view} items={[...(replay ? [["type", "By Type"] as const] : []), ["bets", "Bets"], ["market", "By Market"], ["edge", "By Edge"]]} onPick={setView} />}
            {every.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {replay && Array.isArray(pastBets) && <Pick label="Type" value={typePick ?? ""} on={!!typePick} onPick={(k) => { setType((k || null) as ReplayType | null); setMarket(null); }} items={[["", "All"], ...REPLAY_TYPES.filter((t) => pastBets.some((b) => replayType(b) === t)).map((t) => [t, t] as const)]} />}
                {markets.length > 1 && <Pick label="Market" value={market ?? ""} on={!!market} onPick={(k) => setMarket(k || null)} items={[["", "All", inEdge.length], ...markets.map((l) => [l, l, inEdge.filter((b) => marketOf(b) === l).length] as const)]} />}
                <Pick label="Edge" value={edge ?? ""} on={!!edge} onPick={(k) => setEdge(k || null)} items={[["", "All", inMarket.length], ...byEdge.map(([l, x]) => [l, l, x.bets] as const)]} />
                {view === "bets" && !replay && <Pick label="Status" value={filter} on={filter !== "all"} onPick={setFilter} items={[["all", "All", picked.length], ["open", "Open", openCount], ["settled", "Settled", picked.length - openCount]]} />}
                {hit > 0 && <Pick label="Late Scratches" value={scratch} on={scratch !== "all"} onPick={setScratch} items={[["all", "Include"], ["hide", "Leave Out"], ["only", "Only These", hit]]} title="Bets priced for the wrong lineup. NFL: a starter ahead of him at his position was out. NBA: a teammate was out, or started unexpectedly. This changes every number on this page; nothing is deleted." />}
              </div>
            )}
            {view === "type" && byType.length > 0 ? <SplitTable noClv first="Type" rows={byType} picked={typePick} onPick={(k) => { setType(k as ReplayType | null); setView("bets"); }} />
            : view === "market" && all.length > 0 ? <SplitTable noClv={replay} first="Market" rows={byMarket} picked={market} onPick={(k) => { setMarket(k); setView("bets"); }} />
            : view === "edge" && all.length > 0 ? <SplitTable noClv={replay} first="Edge" rows={byEdge} picked={edge} onPick={(k) => { setEdge(k); setView("bets"); }} />
            : shown.length === 0 ? (
              <div className="mt-2.5 rounded-xl bg-panel px-6 py-10 text-center text-[14px] text-muted">
                {replay && !every.length ? "No past bets saved for this sport." : every.length ? (market || edge || scratch !== "all" ? "No bets match these filters." : `No ${filter} bets right now.`) : kind === "ladder" ? <>No ladders added yet. Open <Link href="/ladders" className="font-semibold text-fg underline">Ladders</Link>, press Paper Trade on one, and pick your rungs.</> : <>No bets logged yet. They appear once projections are uploaded and {kind === "main" ? "a main line" : kind === "star" ? "two or more rungs on a star player's ladder" : sport === "NBA" ? "a Double-Double, Triple-Double or alt line" : "an alt line"} {kind === "star" ? "reach" : "reaches"} {FLOOR}% edge, in the last hour before a game and only after every injury in it is final.</>}
              </div>
            ) : <>
              {/* wide: one row per bet */}
              <div className="mt-2.5 hidden overflow-x-auto @[1000px]:block">
                <table className="w-full text-[14px] tabular-nums">
                  <thead className="text-[12.5px] text-dim">
                    <tr>{COLS.map(([k, h, help]) => <SortTh key={k} quiet label={h} title={help} {...betSort.props(k)} align={left(k) ? "left" : "right"} className={cx("whitespace-nowrap px-2 pb-2.5 font-medium", left(k) ? "text-left" : "text-right")} />)}</tr>
                  </thead>
                  <tbody>
                    {shown.slice(0, limit).map((b) => (
                      <tr key={b.id} className="border-t border-line hover:bg-panel/60">
                        <td className="whitespace-nowrap px-2 text-[13px] text-muted">{day(b)}</td>
                        <td className="px-2 py-2.5">
                          <span className="flex items-center gap-3.5">
                            {photo(b, 32)}
                            <span className="min-w-0">
                              <span className="block max-w-44 truncate font-semibold text-strong">{nameLink(b)}</span>
                              <span className="block whitespace-nowrap text-[12px] text-dim">{versus(b)}</span>
                              <ScratchTag b={b} />
                            </span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2">
                          <span className="block font-semibold text-fg">{pickText(b)}</span>
                          <span className="block text-[12.5px] text-muted">{marketText(b)}{main(b)}</span>
                        </td>
                        <td className="px-2 text-right text-[15px] font-bold text-pos">{pct(b.edge)}</td>
                        <td className="px-2 text-right text-[15px] font-bold text-strong">{am(b.odds)}</td>
                        <td className="px-2"><BookBadge book={b.book} size="sm" className="text-muted" /></td>
                        <td className="px-2 text-right">${dollars(b.stake)}</td>
                        <td className="px-2 text-right">{(b.prob * 100).toFixed(1)}%</td>
                        {!replay && <td className="px-2 text-right text-muted">{b.close ? am(b.close.odds) : "—"}</td>}
                        {!replay && <td className={cx("px-2 text-right", tone(clv(b)))}>{pct(clv(b))}</td>}
                        <td className="whitespace-nowrap px-2 text-right text-muted">{projText(b)}</td>
                        <td className="whitespace-nowrap px-2 text-right">{actualText(b)}</td>
                        <td className="whitespace-nowrap px-2 text-right"><Result b={b} /></td>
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
                          <span className="block text-[12px] text-dim">{day(b)} · {versus(b)}{main(b)}</span>
                          <ScratchTag b={b} />
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-[16px] font-bold text-pos">{pct(b.edge)}</span>
                          <span className="flex items-center justify-end gap-1.5 text-[14px] font-semibold text-strong">{am(b.odds)}<BookBadge book={b.book} size="sm" iconOnly /></span>
                          <span className="block text-[12.5px] text-muted">${dollars(b.stake)} stake</span>
                        </span>
                      </div>
                      <div className={cx("mt-2.5 items-end gap-3 text-[13px]", isDouble(b) ? "flex justify-between" : replay ? "grid grid-cols-[46px_1fr_1fr_auto]" : "grid grid-cols-[46px_46px_1fr_1fr_auto]")}>
                        {([["Our %", `${(b.prob * 100).toFixed(1)}%`], ...(replay ? [] : [["CLV", pct(clv(b)), tone(clv(b))] as const]), ["Projection", projText(b)], ["Actual", actualText(b)]] as readonly (readonly [string, string, string?])[]).map(([l, v, cls]) => (
                          <span key={l}><span className="block text-[11.5px] text-dim">{l}</span><span className={cls ?? "text-fg"}>{v}</span></span>
                        ))}
                        <span className="text-right"><Result b={b} /></span>
                      </div>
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
              {replay ? <>Finished games run through the Paper Trades rules as they were before the Dec 29, 2026 stake change: a full unit on every bet, and star ladder rungs up to +{ALT_MAX_ODDS}. It uses prices from about 5 to 10 minutes before each start and the last projections made before that. Bets already in your live record are left out, and so are edges over {REPLAY_MAX_EDGE * 100}%, which were stray prices. Injury news from the time can&apos;t be fully rebuilt, so trust these a little less than live bets. There is one price per bet, so there is no CLV. Star Ladders and Alternates can include the same bet.</>
                : kind === "ladder" ? "You pick these on the Ladders page, at the best price shown when you add them. Injuries aren't checked first. You can take a rung off there until its game starts."
                : kind === "star" ? `Overs above the main line at ${FLOOR}%+ edge, up to +${STAR_MAX_ODDS}, for players on your star list, when at least two rungs on a ladder qualify. One unit covers the whole ladder, with more on the lower rungs so each pays about the same. Before Dec 29, 2026, every rung was a full unit and went up to +${ALT_MAX_ODDS}. Rungs on one player tend to win and lose together, and a rung can also be in Alternates.`
                : kind === "main" ? `Main lines are picked like the ones on Plays: the best market when a player's markets overlap, logged at the best book.${sport === "NFL" ? " Anytime TDs are Yes only. Kicking, interception and longest completion bets are left out: they can't be graded." : " First quarter bets are left out: they can't be graded."}`
                : <>Alt lines are picked like the ones on Plays: the best line for each player and market, logged at the best book.{sport === "NBA" && " Double-Doubles and Triple-Doubles are priced by our simulation, not the projection file's numbers; their Projection and Actual show points / rebounds / assists."}</>}
              {!replay && <>{" "}The price is tracked until the start, then each bet is graded from the ESPN box score. The site checks every 15 minutes.</>}{!replay && kind !== "ladder" && <> New bets wait until every injury in the game is final{sport === "NBA" ? ", both lineups are confirmed, and the projections are newer than the injury news and match who is playing" : ", and until the projections leave out any ruled-out starter ahead of the player at his position"}.</>}
            </p>
          </section>
        </>
      )}
    </div>
  );
}

"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { band, runAudit, summarize, type AuditLine, type MarketSummary } from "@/lib/audit";
import { auditPrompt } from "@/lib/auditPrompts";
import { pricingPos, samePricing } from "@/lib/positions";
import { normName, resolveSet } from "@/lib/projections";
import type { Sport } from "@/lib/types";
import { useLinkedSets } from "@/lib/useProjections";
import { CHIP, TINTS, cx } from "@/components/ui";
import { SortTh, oddsKey, useSort } from "@/components/sortable";
import { PlayerPic } from "@/components/plays/common";
import { nflTeam } from "@/components/model/common";
import { IUpload, IX } from "@/components/icons";

interface SavedAudit { id: string; at: string; file: string; sport: string; lines: AuditLine[] }
type View = "off" | "all" | "none";
const KEY = "propsim-audits";
const PAGE = 50; // lines shown before "Show more"
const load = (): SavedAudit[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const save = (a: SavedAudit[]) => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 30))); } catch { /* storage full or blocked */ } };

const am = (v: number | null) => (v == null ? "—" : v > 0 ? `+${v}` : `${v}`);
const pts = (d: number) => `${d > 0 ? "+" : ""}${d.toFixed(1)}`;
const TINT = { ok: TINTS[1], warn: TINTS[2], bad: TINTS[3], none: "text-dim" } as const;
const BAR = { ok: "bg-pos", warn: "bg-warn", bad: "bg-neg" } as const;
const BANDS = [["ok", "within 1 point"], ["warn", "1 to 2 points off"], ["bad", "more than 2 points off"]] as const;

const PRIMARY = "h-9 shrink-0 rounded-lg bg-fg px-4 text-[13.5px] font-semibold text-bg hover:opacity-90";
const QUIET = "h-9 shrink-0 rounded-lg bg-panel-2 px-3.5 text-[13.5px] font-semibold text-fg ring-1 ring-line-2 hover:bg-line";
const H2 = "text-[17px] font-bold tracking-[-0.01em] text-strong";

const SAME_HELP = "Unabated rounds yardage and completions to a whole percent. This shows whether we match once ours is rounded too";
const sameText = (l: AuditLine) => (l.sameWhole == null ? null : l.sameWhole ? "Yes" : "No");

/** How a saved check did: priced lines, how many fell in each band, and the size of the misses. */
function score(lines: AuditLine[]) {
  const off = lines.filter((l) => l.diff != null).map((l) => Math.abs(l.diff!));
  const count = { ok: 0, warn: 0, bad: 0, none: lines.length - off.length };
  for (const d of off) count[band(d)]++;
  return { n: off.length, count, avg: off.length ? off.reduce((a, d) => a + d, 0) / off.length : null, worst: off.length ? Math.max(...off) : null };
}

const OffChip = ({ d, signed }: { d: number; signed?: boolean }) => <span className={cx(CHIP, "min-w-[62px] tabular-nums", TINT[band(d)])}>{signed ? pts(d) : d.toFixed(1)}</span>;

/** Step 1: the prompt to run on Unabated, for either sport. */
function Prompts() {
  const [copied, setCopied] = useState<string | null>(null);
  const [open, setOpen] = useState<"NFL" | "NBA" | null>(null);
  const copy = async (sport: "NFL" | "NBA") => {
    try { await navigator.clipboard.writeText(auditPrompt(sport)); setCopied(sport); setTimeout(() => setCopied(null), 1800); } catch { setOpen(sport); }
  };
  return (
    <div className="min-w-0">
      <p className="text-[14.5px] font-semibold text-strong">1. Copy the prompt</p>
      <p className="mt-0.5 text-[13px] text-muted">Upload the same projections here and on Unabated. Then paste this into Claude in Chrome on Unabated.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(["NFL", "NBA"] as const).map((s) => <button key={s} onClick={() => copy(s)} className={cx(QUIET, copied === s && "text-pos")}>{copied === s ? "Copied" : `Copy ${s} prompt`}</button>)}
      </div>
      <div className="mt-2 flex gap-4 text-[12.5px] text-muted">
        {(["NFL", "NBA"] as const).map((s) => <button key={s} aria-expanded={open === s} onClick={() => setOpen(open === s ? null : s)} className="py-1 hover:text-fg">{open === s ? `Hide ${s} prompt` : `Read ${s} prompt`}</button>)}
      </div>
      {open && <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-bg p-3 text-[12px] leading-relaxed text-fg">{auditPrompt(open)}</pre>}
    </div>
  );
}

function Summary({ rows: raw, onPick, picked }: { rows: MarketSummary[]; onPick: (m: string | null) => void; picked: string | null }) {
  const { sorted: rows, props } = useSort(raw, { market: (r) => r.market, n: (r) => r.n, avg: (r) => (r.n ? r.avg : null), worst: (r) => (r.n ? r.worst : null), same: (r) => (r.same == null ? null : r.same / r.n) }, ["market"]);
  const th = "whitespace-nowrap px-2 pb-2 pt-3 align-bottom font-medium max-sm:px-1", td = "border-t border-line/60 px-2 py-2.5 text-center max-sm:px-1";
  return (
    <section>
      <h2 className={H2}>By Market</h2>
      <p className="mt-0.5 text-[13px] text-muted">Points off Unabated&apos;s win %. Select a market to see only its lines.</p>
      <div className="mt-2.5 overflow-hidden rounded-xl bg-panel">
        <table className="w-full border-separate border-spacing-0 text-[13.5px] tabular-nums">
          <thead className="text-[12.5px] text-muted">
            <tr>
              <SortTh quiet label="Market" {...props("market")} align="left" className={cx(th, "pl-4 text-left max-sm:pl-3")} />
              <SortTh quiet label="Lines" {...props("n")} className={th} />
              <SortTh quiet label="Average" {...props("avg")} className={th} title="Average points off" />
              <SortTh quiet label="Worst" {...props("worst")} className={th} title="The line furthest off. Green is within 1 point, yellow is 1 to 2, red is more than 2" />
              <SortTh quiet label="Same Whole %" {...props("same")} className={cx(th, "pr-4 max-sm:whitespace-normal max-sm:pr-3")} title={SAME_HELP} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.market} onClick={() => onPick(picked === r.market ? null : r.market)} className={cx("cursor-pointer hover:bg-panel-2/60", picked === r.market && "bg-panel-2")}>
                <td className={cx(td, "pl-4 !text-left max-sm:pl-3")}><button aria-pressed={picked === r.market} className="text-left font-semibold text-strong">{r.market}</button>{r.skipped > 0 && <span className="whitespace-nowrap text-[12px] text-dim">{" "}{r.skipped} not priced</span>}</td>
                <td className={td}>{r.n}</td>
                <td className={cx(td, "text-muted")}>{r.n ? r.avg.toFixed(1) : "—"}</td>
                <td className={td}>{r.n ? <OffChip d={r.worst} /> : <span className="text-dim">—</span>}</td>
                <td className={cx(td, "whitespace-nowrap pr-4 text-muted max-sm:pr-3")}>{r.same == null ? <span className="text-dim">—</span> : `${r.same} of ${r.n}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const LINE_COLS: [string, string, "left" | "right", string?][] = [
  ["player", "Player", "left"], ["market", "Bet", "left"], ["proj", "Projection", "left"], ["theirs", "Unabated", "right", "Unabated's fair odds"], ["ours", "Ours", "right", "Our fair odds"],
  ["off", "Points Off", "right", "Our win % minus Unabated's. Plus means we think the over is more likely than they do"],
  ["same", "Same Whole %", "right", SAME_HELP],
];
function Lines({ lines: raw, sport }: { lines: AuditLine[]; sport: Sport }) {
  const { sorted: lines, sort, pick, props } = useSort(raw, {
    player: (l) => l.player, market: (l) => l.market, proj: (l) => l.proj, theirs: (l) => oddsKey(l.theirs), ours: (l) => oddsKey(l.ours), off: (l) => (l.diff == null ? null : Math.abs(l.diff)), same: (l) => (l.sameWhole == null ? null : Number(l.sameWhole)),
  }, ["player", "market", "proj"]);
  const [limit, setLimit] = useState(PAGE);
  // photos and team colors for players in the current slate, matched by name; anyone else shows initials
  const { slate } = useSportData(sport);
  const byName = useMemo(() => new Map(Object.values(slate?.players ?? {}).map((p) => [p.name.toLowerCase(), p])), [slate]);
  const teams = useMemo(() => new Map(Object.values(slate?.teams ?? {}).map((t) => [t.abbr, t])), [slate]);
  const photo = (l: AuditLine, size: number) => (
    <PlayerPic name={l.player} team={teams.get(l.team) ?? (sport === "NFL" ? nflTeam(l.team) : undefined)} src={byName.get(l.player.toLowerCase())?.headshot} size={size} />
  );
  const off = (l: AuditLine) => (l.diff == null ? <span className="text-[12.5px] text-muted">{l.note}</span> : <OffChip d={l.diff} signed />);
  const who = (l: AuditLine) => [l.pos, l.team].filter(Boolean).join(" · ");
  return (
    <div className="@container mt-2.5">
      {/* wide: one row per line */}
      <div className="hidden overflow-x-auto @[720px]:block">
        <table className="w-full text-[14px] tabular-nums">
          <thead className="text-[12.5px] text-dim">
            <tr>{LINE_COLS.map(([k, h, align, help]) => <SortTh key={k} quiet label={h} title={help} {...props(k)} align={align} className={cx("whitespace-nowrap px-2 pb-2.5 font-medium", align === "left" ? "text-left" : "text-right")} />)}</tr>
          </thead>
          <tbody>
            {lines.slice(0, limit).map((l, i) => (
              <tr key={i} className="border-t border-line hover:bg-panel/60">
                <td className="px-2 py-2.5">
                  <span className="flex items-center gap-3.5">
                    {photo(l, 32)}
                    <span className="min-w-0"><span className="block max-w-44 truncate font-semibold text-strong">{l.player}</span><span className="block text-[12px] text-dim">{who(l)}</span></span>
                  </span>
                </td>
                <td className="whitespace-nowrap px-2"><span className="block font-semibold text-fg">Over {l.line}</span><span className="block text-[12.5px] text-muted">{l.market}</span></td>
                <td className="px-2 text-[13px] text-muted">{l.proj || "—"}</td>
                <td className="px-2 text-right font-semibold text-fg">{am(l.theirs)}</td>
                <td className="px-2 text-right font-semibold text-fg">{am(l.ours)}</td>
                <td className="px-2 text-right">{off(l)}</td>
                <td className="px-2 text-right text-muted">{sameText(l) ?? <span className="text-dim">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* narrow: stacked, with a sort menu in place of the headings */}
      <div className="@[720px]:hidden">
        <label className="mb-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted">
          Sort
          <select value={sort.key ?? ""} onChange={(ev) => pick(ev.target.value || null)} className="bg-transparent font-semibold text-fg outline-none">
            <option value="">Furthest Off</option>
            <option value="player">Player</option>
            <option value="market">Market</option>
          </select>
        </label>
        <ul className="tabular-nums">
          {lines.slice(0, limit).map((l, i) => (
            <li key={i} className="border-t border-line py-3">
              <div className="flex items-center gap-3.5">
                {photo(l, 34)}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-strong">{l.player}</span>
                  <span className="block text-[14px] font-medium leading-snug text-fg">Over {l.line} {l.market}</span>
                  <span className="block text-[12px] text-dim">{[who(l), l.proj].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="max-w-[40%] shrink-0 text-right">{off(l)}</span>
              </div>
              <p className="mt-2 text-[13px] text-muted">Unabated <b className="font-semibold text-fg">{am(l.theirs)}</b><span className="ml-5">Ours <b className="font-semibold text-fg">{am(l.ours)}</b></span>{sameText(l) && <span className="ml-5">Same whole % <b className="font-semibold text-fg">{sameText(l)}</b></span>}</p>
            </li>
          ))}
        </ul>
      </div>
      {lines.length > limit && (
        <button onClick={() => setLimit((n) => n + PAGE)} className="mt-2 h-10 w-full rounded-lg bg-panel text-[13px] font-semibold text-muted hover:bg-panel-2 hover:text-fg">
          Show {Math.min(PAGE, lines.length - limit)} more · {lines.length - limit} left
        </button>
      )}
    </div>
  );
}

/** NBA players the site prices at another position than the CSV shows. This page prices with the CSV's, so the misses alone would hide it. */
function PositionCheck({ lines }: { lines: AuditLine[] }) {
  const { slate } = useSportData("NBA");
  const sets = useLinkedSets("NBA");
  const active = useApp((s) => s.activeSet.NBA);
  const proj = useMemo(() => resolveSet(active, sets), [active, sets]);
  const { diff, checked, total } = useMemo(() => {
    const byName = new Map(Object.values(slate?.players ?? {}).map((p) => [normName(p.name), p]));
    const csv = new Map(lines.filter((l) => l.pos).map((l) => [l.player, l.pos]));
    const seen = [...csv].flatMap(([name, theirs]) => {
      const p = byName.get(normName(name));
      return p ? [{ name, theirs, ours: pricingPos("NBA", p.pos, proj[p.id]?.pos, p.name) }] : [];
    });
    return { diff: seen.filter((x) => !samePricing(x.theirs, x.ours)), checked: seen.length, total: csv.size };
  }, [slate, proj, lines]);
  if (!total) return null;
  return (
    <section className="rounded-xl bg-panel px-5 py-4">
      <h2 className={H2}>Positions</h2>
      <p className="mt-0.5 text-[13px] text-muted">
        {!checked ? "None of these players are on the site's current NBA slate, so positions couldn't be compared."
          : `${diff.length ? `${diff.length} of ${checked} players are priced at a different position on the site, so their live odds can be further off than shown here.` : `All ${checked} players we could compare are priced at the same position as Unabated.`}${checked < total ? ` ${total - checked} aren't on the current slate.` : ""}`}
        {checked > 0 && !Object.keys(proj).length && " No NBA projections are loaded, so this uses roster positions."}
      </p>
      {diff.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px]">
          {diff.map((x) => <li key={x.name}><b className="font-semibold text-strong">{x.name}</b> <span className="text-muted">Unabated {x.theirs}, site {x.ours}</span></li>)}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-0.5 text-[24px] font-bold leading-tight tracking-[-0.02em] tabular-nums text-strong">{value}</div>
      <div className="mt-0.5 text-[12.5px] text-dim">{sub}</div>
    </div>
  );
}

export default function AuditPage() {
  const sim = useApp((s) => s.settings.sim);
  const [history, setHistory] = useState<SavedAudit[]>([]);
  const [current, setCurrent] = useState<SavedAudit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [market, setMarket] = useState<string | null>(null);
  const [view, setView] = useState<View>("off");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const h = load(); setHistory(h); setCurrent(h[0] ?? null); }, []);

  const show = (a: SavedAudit) => { setCurrent(a); setMarket(null); setView("off"); };
  const ingest = async (f: File) => {
    const res = runAudit(await f.text(), sim);
    if (res.error || !res.lines.length) { setError(res.error ?? "No lines with fair odds found in that file."); return; }
    setError(null);
    const a: SavedAudit = { id: `${Date.now()}`, at: new Date().toISOString(), file: f.name, sport: res.sport ?? "", lines: res.lines };
    const h = [a, ...history];
    setHistory(h); save(h); show(a);
  };
  const remove = (id: string) => { const h = history.filter((x) => x.id !== id); setHistory(h); save(h); if (current?.id === id) { if (h[0]) show(h[0]); else setCurrent(null); } };

  const summary = useMemo(() => (current ? summarize(current.lines) : []), [current]);
  const inMarket = useMemo(() => (current?.lines ?? []).filter((l) => !market || l.market === market).sort((a, b) => Math.abs(b.diff ?? -1) - Math.abs(a.diff ?? -1)), [current, market]);
  const lists: Record<View, AuditLine[]> = { off: inMarket.filter((l) => l.diff != null && Math.abs(l.diff) > 1), all: inMarket, none: inMarket.filter((l) => l.diff == null) };
  const views = ([["off", "Over 1 Point Off"], ["all", "All"], ["none", "Not Priced"]] as const).filter(([k]) => k !== "none" || lists.none.length > 0);
  const shownView: View = view === "none" && !lists.none.length ? "off" : view;
  const shown = lists[shownView];
  const total = score(current?.lines ?? []);
  const share = (n: number) => (total.n ? Math.round((n / total.n) * 100) : 0);

  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">Audit</h1>
      <p className="mt-1 text-[14px] text-muted">Our fair odds vs Unabated&apos;s</p>

      <section
        aria-label="New check"
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) ingest(f); }}
        className={cx("mt-5 grid gap-x-8 gap-y-5 rounded-xl border border-dashed p-5 md:grid-cols-2", drag ? "border-fg bg-panel-2" : "border-line-2 bg-panel")}
      >
        <Prompts />
        <div className="min-w-0 border-t border-line/60 pt-5 md:border-l md:border-t-0 md:pl-8 md:pt-0">
          <p className="text-[14.5px] font-semibold text-strong">2. Add the CSV it makes</p>
          <p className="mt-0.5 text-[13px] text-muted">Drop the file anywhere in this box, or choose it. We price every line and compare.</p>
          <button onClick={() => fileRef.current?.click()} className={cx(PRIMARY, "mt-3 inline-flex items-center gap-2")}><IUpload className="h-4 w-4" />Choose CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) ingest(f); e.target.value = ""; }} />
          {error && <p role="alert" className="mt-3 text-[13.5px] text-neg">{error}</p>}
        </div>
      </section>

      {current && (
        <div className="mt-6 space-y-6">
          <section className="rounded-xl bg-panel px-5 py-4">
            <h2 className={cx(H2, "break-words")}>{current.file}</h2>
            <p className="mt-0.5 text-[13px] text-muted">{current.sport} · checked {new Date(current.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-4">
              <Stat label="Within 1 Point" value={total.n ? `${share(total.count.ok)}%` : "—"} sub={`${total.count.ok} of ${total.n} lines`} />
              <Stat label="Average Miss" value={total.avg == null ? "—" : total.avg.toFixed(1)} sub="points of win %" />
              <Stat label="Worst Miss" value={total.worst == null ? "—" : total.worst.toFixed(1)} sub="points of win %" />
              <Stat label="Not Priced" value={`${total.count.none}`} sub="lines we couldn't compare" />
            </div>
            {total.n > 0 && <>
              <div aria-hidden className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full">
                {BANDS.map(([k]) => total.count[k] > 0 && <span key={k} className={BAR[k]} style={{ flexGrow: total.count[k] }} />)}
              </div>
              <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
                {BANDS.map(([k, l]) => <li key={k} className="flex items-center gap-1.5"><span className={cx("h-2 w-2 rounded-full", BAR[k])} /><b className="font-semibold text-fg">{total.count[k]}</b> {l}</li>)}
              </ul>
            </>}
          </section>

          {current.sport === "NBA" && <PositionCheck lines={current.lines} />}

          <div className="grid items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)] xl:gap-8">
            <Summary rows={summary} picked={market} onPick={setMarket} />
            <section className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <h2 className={H2}>{market ?? "Lines"}{market && <button onClick={() => setMarket(null)} className="ml-3 text-[13px] font-medium text-muted hover:text-fg">Show All Markets</button>}</h2>
                <div role="tablist" aria-label="Lines shown" className="flex gap-1">
                  {views.map(([k, l]) => (
                    <button key={k} role="tab" aria-selected={shownView === k} onClick={() => setView(k)} className={cx("h-9 whitespace-nowrap rounded-lg px-2.5 text-[13.5px] font-semibold sm:px-3", shownView === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>{l}<span className="ml-1.5 text-[12.5px] font-medium text-dim">{lists[k].length}</span></button>
                  ))}
                </div>
              </div>
              {shown.length
                ? <Lines key={`${current.id}${market}${shownView}`} lines={shown} sport={(current.sport || "NFL") as Sport} />
                : <div className="mt-2.5 rounded-xl bg-panel px-6 py-10 text-center text-[14px] text-muted">{lists.none.length === inMarket.length ? "None of these lines could be priced." : "Every line we priced here is within 1 point of Unabated."}</div>}
            </section>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <section className="mt-8">
          <h2 className={H2}>Past Checks</h2>
          <p className="mt-0.5 text-[13px] text-muted">Saved in this browser only. Select one to open it.</p>
          <ul className="mt-2.5 overflow-hidden rounded-xl bg-panel">
            {history.map((h) => {
              const s = score(h.lines);
              const on = current?.id === h.id;
              return (
                <li key={h.id} className={cx("flex items-center border-t border-line/60 pr-2 first:border-t-0", on ? "bg-panel-2" : "hover:bg-panel-2/60")}>
                  <button aria-current={on || undefined} onClick={() => { show(h); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-strong">{h.file}</span>
                      <span className="block text-[12.5px] text-muted">{h.sport} · {new Date(h.at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}</span>
                    </span>
                    <span className="shrink-0 text-right text-[12.5px] tabular-nums text-muted"><b className="block text-[14px] font-semibold text-fg">{s.count.ok} of {s.n}</b>within 1 point</span>
                    {s.worst != null && <span className="hidden shrink-0 items-center gap-2 text-[12.5px] text-muted sm:flex">Worst <OffChip d={s.worst} /></span>}
                  </button>
                  <button onClick={() => remove(h.id)} aria-label={`Delete ${h.file}`} title="Delete this check" className="ml-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-dim hover:bg-line hover:text-neg"><IX className="h-4 w-4" /></button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

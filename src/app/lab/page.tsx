"use client";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import { marketsFor, MARKET_BY_KEY } from "@/lib/markets";
import { formatOdds, formatPct } from "@/lib/odds";
import { BOOK_BY_KEY } from "@/lib/types";
import type { EvalProp } from "@/lib/evaluate";
import ProjectionPicker from "@/components/ProjectionPicker";
import { BookBadge, Headshot, TeamLogo, cx, fmtLine, fmtTime } from "@/components/ui";

/** Design lab: five table redesigns on live data. Not linked in the nav; /lab or /lab?v=1..5 */

interface Row {
  e: EvalProp;
  over: boolean;
  lean: string; // "Over 16.5"
  proj: number | null;
  gap: number | null;
  fair: number | null;
  best?: { book: string; odds: number };
  edge: number | null;
  books: { book: string; odds: number; edge: number | null }[]; // lean side, main line, best → worst
  other: { best?: { book: string; odds: number }; edge: number | null; fair: number | null; lean: string };
}

function toRows(evals: EvalProp[], market: string): Row[] {
  return evals
    .filter((e) => e.market.key === market && !e.prop.alt)
    .map((e) => {
      const over = e.side === "over";
      const sideBooks = (o: boolean) =>
        e.books
          .filter((b) => b.line === e.line && (o ? b.over : b.under) != null)
          .map((b) => ({ book: b.book, odds: (o ? b.over : b.under)!, edge: (o ? b.edgeOver : b.edgeUnder) ?? null }))
          .sort((a, b) => b.odds - a.odds);
      const bks = sideBooks(over);
      const opp = sideBooks(!over);
      const lbl = (o: boolean) => (e.market.binary ? (o ? "Yes" : "No") : `${o ? "Over" : "Under"} ${fmtLine(e.line)}`);
      return {
        e, over, lean: lbl(over),
        proj: e.projection ?? null,
        gap: e.projection != null && !e.market.binary ? e.projection - e.line : null,
        fair: e.fair ? (over ? e.fair.over : e.fair.under) : null,
        best: bks[0] ? { book: bks[0].book, odds: bks[0].odds } : undefined,
        edge: bks[0]?.edge ?? null,
        books: bks,
        other: { best: opp[0] ? { book: opp[0].book, odds: opp[0].odds } : undefined, edge: opp[0]?.edge ?? null, fair: e.fair ? (over ? e.fair.under : e.fair.over) : null, lean: lbl(!over) },
      };
    })
    .sort((a, b) => (b.edge ?? -9) - (a.edge ?? -9));
}

const tint = (x: number | null) => (x == null || x < 0.03 ? undefined : x >= 0.2 ? "rgba(34,197,94,0.32)" : x >= 0.1 ? "rgba(34,197,94,0.18)" : "rgba(34,197,94,0.08)");
const edgeText = (x: number | null) => (x == null ? "text-[#7b8494]" : x >= 0.2 ? "text-[#4ade80]" : x > 0 ? "text-[#e8eaee]" : "text-[#f87171]");
const H = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <th className={cx("whitespace-nowrap px-3 py-3 text-left text-[12px] font-semibold uppercase tracking-wider text-[#a3acbb]", className)}>{children}</th>
);
const Lean = ({ r, size = "md" }: { r: Row; size?: "md" | "lg" }) => (
  <span className={cx("inline-flex items-center whitespace-nowrap rounded-md font-bold", size === "lg" ? "px-2.5 py-1 text-[15px]" : "px-2 py-0.5 text-[13px]", r.over ? "bg-[#22c55e26] text-[#4ade80]" : "bg-[#ef444426] text-[#f87171]")}>{r.lean}</span>
);
const Player = ({ r, size = 34 }: { r: Row; size?: number }) => (
  <div className="flex items-center gap-3">
    <Headshot name={r.e.player.name} color={r.e.team.color} size={size} src={r.e.player.headshot} />
    <div className="min-w-0">
      <div className="truncate text-[15px] font-semibold text-white">{r.e.player.name}</div>
      <div className="truncate text-[12px] text-[#a3acbb]">{r.e.team.abbr} {r.e.game.homeId === r.e.team.id ? "vs" : "@"} {r.e.opp.abbr} · {fmtTime(r.e.game.start)}</div>
    </div>
  </div>
);
const EdgeBadge = ({ x, big }: { x: number | null; big?: boolean }) => (
  <span className={cx("inline-flex justify-center rounded-lg font-bold tabular-nums", big ? "min-w-24 px-3 py-1.5 text-[18px]" : "min-w-20 px-2.5 py-1 text-[14px]", edgeText(x))} style={{ background: tint(x) }}>{formatPct(x)}</span>
);

// ---------- 1. Clean Table ----------
function V1({ rows, bookCols }: { rows: Row[]; bookCols: string[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[#2c313d] bg-[#101216]">
      <table className="w-full text-[14px]">
        <thead className="border-b border-[#2c313d] bg-[#161920]">
          <tr><H>Player</H><H>Bet</H><H className="text-right">Projection</H><H className="text-right">Fair</H><H>Best Price</H><H className="text-center">Edge</H>
            {bookCols.map((k) => <H key={k} className="text-center"><span className="inline-flex justify-center normal-case"><BookBadge book={k} size="sm" className="text-[12px] font-semibold text-white" /></span></H>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.e.prop.id} className={cx("border-b border-[#222630]", i % 2 && "bg-[#13161b]")}>
              <td className="px-3 py-3"><Player r={r} /></td>
              <td className="px-3"><Lean r={r} /></td>
              <td className="px-3 text-right tabular-nums"><div className="text-[15px] font-semibold text-white">{r.proj?.toFixed(1) ?? "—"}</div>{r.gap != null && <div className={cx("text-[12px]", (r.over ? r.gap > 0 : r.gap < 0) ? "text-[#4ade80]" : "text-[#f87171]")}>{r.gap > 0 ? "+" : ""}{r.gap.toFixed(1)}</div>}</td>
              <td className="px-3 text-right tabular-nums text-[#c7cdd8]">{formatOdds(r.fair)}</td>
              <td className="px-3">{r.best && <span className="flex items-center gap-2"><b className="text-[15px] tabular-nums text-white">{formatOdds(r.best.odds)}</b><BookBadge book={r.best.book} size="sm" className="text-[12px] text-[#c7cdd8]" /></span>}</td>
              <td className="px-3 text-center"><EdgeBadge x={r.edge} /></td>
              {bookCols.map((k) => {
                const b = r.books.find((x) => x.book === k);
                return <td key={k} className="px-2 text-center tabular-nums" style={{ background: tint(b?.edge ?? null) }}>{b ? <span className={cx("text-[14px]", r.best?.book === k ? "font-bold text-[#4ade80]" : "text-[#e8eaee]")}>{formatOdds(b.odds)}</span> : <span className="text-[#5c6472]">–</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- 2. Card Rows ----------
function V2({ rows }: { rows: Row[] }) {
  return (
    <div className="grid gap-3">
      {rows.map((r) => (
        <div key={r.e.prop.id} className="grid grid-cols-[minmax(220px,1.2fr)_minmax(160px,1fr)_120px_minmax(200px,1.2fr)_auto] items-center gap-4 rounded-2xl border border-[#2c313d] bg-[#13161b] px-5 py-4">
          <Player r={r} size={44} />
          <div><div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#a3acbb]">Bet</div><Lean r={r} size="lg" /></div>
          <div><div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#a3acbb]">Projection</div><div className="text-[18px] font-bold tabular-nums text-white">{r.proj?.toFixed(1) ?? "—"}</div></div>
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#a3acbb]">Best Price · Fair {formatOdds(r.fair)}</div>
            {r.best && <div className="flex items-center gap-2"><span className="text-[20px] font-bold tabular-nums text-white">{formatOdds(r.best.odds)}</span><BookBadge book={r.best.book} size="md" className="text-[13px] text-[#c7cdd8]" /></div>}
            <div className="mt-1 truncate text-[12px] text-[#a3acbb]">Next Best: {r.books.slice(1, 4).map((b) => `${formatOdds(b.odds)} ${BOOK_BY_KEY[b.book]?.name}`).join(" · ") || "Only Book"}</div>
          </div>
          <EdgeBadge x={r.edge} big />
        </div>
      ))}
    </div>
  );
}

// ---------- 3. Heat Strip ----------
function V3({ rows }: { rows: Row[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[#2c313d] bg-[#101216]">
      <table className="w-full text-[14px]">
        <thead className="border-b border-[#2c313d] bg-[#161920]"><tr><H>Player</H><H>Bet</H><H className="text-right">Projection</H><H className="text-center">Edge</H><H>Every Book · Best → Worst</H></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.e.prop.id} className="border-b border-[#222630]">
              <td className="px-3 py-3"><Player r={r} /></td>
              <td className="px-3"><Lean r={r} /></td>
              <td className="px-3 text-right text-[15px] font-semibold tabular-nums text-white">{r.proj?.toFixed(1) ?? "—"}</td>
              <td className="px-3 text-center"><EdgeBadge x={r.edge} /></td>
              <td className="px-3 py-2">
                <div className="flex gap-1">
                  {r.books.map((b) => (
                    <div key={b.book} className="flex w-[74px] flex-col items-center rounded-md border border-[#2c313d] py-1" style={{ background: tint(b.edge) ?? "#161920" }} title={`Edge ${formatPct(b.edge)}`}>
                      <BookBadge book={b.book} size="xs" className="text-[10px] text-[#c7cdd8] [&>span:last-child]:max-w-[44px]" />
                      <span className="text-[14px] font-semibold tabular-nums text-white">{formatOdds(b.odds)}</span>
                    </div>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- 4. Leaderboard ----------
function V4({ rows }: { rows: Row[] }) {
  return (
    <div className="rounded-xl border border-[#2c313d] bg-[#101216]">
      {rows.map((r, i) => (
        <div key={r.e.prop.id} className="flex items-center gap-5 border-b border-[#222630] px-5 py-3.5 last:border-0">
          <span className="w-8 text-center text-[22px] font-black tabular-nums text-[#5c6472]">{i + 1}</span>
          <div className="w-64"><Player r={r} size={40} /></div>
          <div className="flex-1">
            <div className="flex items-baseline gap-3">
              <span className={cx("text-[17px] font-bold", r.over ? "text-[#4ade80]" : "text-[#f87171]")}>{r.lean}</span>
              <span className="text-[14px] text-[#c7cdd8]">{MARKET_BY_KEY[r.e.market.key].label}</span>
            </div>
            <div className="text-[13px] text-[#a3acbb]">Projection <b className="text-white">{r.proj?.toFixed(1) ?? "—"}</b> · Fair <b className="text-white">{formatOdds(r.fair)}</b></div>
          </div>
          {r.best && <div className="text-right"><div className="text-[20px] font-bold tabular-nums text-white">{formatOdds(r.best.odds)}</div><BookBadge book={r.best.book} size="sm" className="text-[12px] text-[#c7cdd8]" /></div>}
          <div className={cx("w-28 text-right text-[24px] font-black tabular-nums", edgeText(r.edge))}>{formatPct(r.edge)}</div>
        </div>
      ))}
    </div>
  );
}

// ---------- 5. Two-Sided Board ----------
function V5({ rows }: { rows: Row[] }) {
  const Side = ({ lean, best, edge, fair, over, active }: { lean: string; best?: { book: string; odds: number }; edge: number | null; fair: number | null; over: boolean; active: boolean }) => (
    <div className={cx("rounded-lg border px-3 py-2", active ? "border-[#22c55e66]" : "border-[#2c313d] opacity-60")} style={{ background: active ? tint(edge) : undefined }}>
      <div className="flex items-center justify-between">
        <span className={cx("text-[13px] font-bold", over ? "text-[#4ade80]" : "text-[#f87171]")}>{lean}</span>
        <span className={cx("text-[13px] font-bold tabular-nums", edgeText(edge))}>{formatPct(edge)}</span>
      </div>
      <div className="mt-0.5 flex items-center justify-between">
        {best ? <span className="flex items-center gap-1.5"><b className="text-[16px] tabular-nums text-white">{formatOdds(best.odds)}</b><BookBadge book={best.book} size="xs" className="text-[11px] text-[#c7cdd8]" /></span> : <span className="text-[#5c6472]">—</span>}
        <span className="text-[12px] text-[#a3acbb]">Fair {formatOdds(fair)}</span>
      </div>
    </div>
  );
  return (
    <div className="overflow-x-auto rounded-xl border border-[#2c313d] bg-[#101216]">
      <table className="w-full text-[14px]">
        <thead className="border-b border-[#2c313d] bg-[#161920]"><tr><H>Player</H><H className="text-center">Projection</H><H>Over</H><H>Under</H></tr></thead>
        <tbody>
          {rows.map((r) => {
            const o = r.over ? { lean: r.lean, best: r.best, edge: r.edge, fair: r.fair } : r.other;
            const u = r.over ? r.other : { lean: r.lean, best: r.best, edge: r.edge, fair: r.fair };
            return (
              <tr key={r.e.prop.id} className="border-b border-[#222630]">
                <td className="px-3 py-3"><Player r={r} /></td>
                <td className="px-3 text-center"><div className="text-[17px] font-bold tabular-nums text-white">{r.proj?.toFixed(1) ?? "—"}</div><div className="text-[12px] text-[#a3acbb]">Line {fmtLine(r.e.line)}</div></td>
                <td className="w-[300px] px-2 py-2"><Side {...o} over active={r.over} /></td>
                <td className="w-[300px] px-2 py-2"><Side {...u} over={false} active={!r.over} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const NAMES = ["", "1 · Clean Table", "2 · Card Rows", "3 · Heat Strip", "4 · Leaderboard", "5 · Two-Sided Board"];

function Lab() {
  const sport = useApp((s) => s.sport);
  const v = Number(useSearchParams().get("v") ?? 0);
  const { evals, loading } = useEvaluated(sport);
  const markets = marketsFor(sport).filter((m) => evals.some((e) => e.market.key === m.key && !e.prop.alt));
  const [market, setMarket] = useState("pts");
  const rows = useMemo(() => toRows(evals, market).slice(0, 10), [evals, market]);
  const bookCols = useMemo(() => Array.from(new Set(rows.flatMap((r) => r.books.map((b) => b.book)))), [rows]);
  if (loading) return <div className="p-8 text-[#a3acbb]">Loading…</div>;
  const show = (n: number) => !v || v === n;
  return (
    <div className="space-y-8 pb-20 font-sans">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-bold text-white">Table Redesigns</h1>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-[#22c55e80] bg-[#22c55e1a] px-3 text-[14px]">
          <span className="font-semibold text-[#4ade80]">Market</span>
          <select value={market} onChange={(e) => setMarket(e.target.value)} className="bg-transparent font-semibold text-white outline-none">
            {markets.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </label>
        <ProjectionPicker />
        <span className="text-[13px] text-[#a3acbb]">Top 10 by edge · live prices · {sport}</span>
      </div>
      {[V1, V2, V3, V4, V5].map((C, i) =>
        show(i + 1) ? (
          <section key={i} className="space-y-3">
            <h2 className="text-[17px] font-bold text-white">{NAMES[i + 1]}</h2>
            {i === 0 ? <V1 rows={rows} bookCols={bookCols} /> : <C rows={rows} bookCols={bookCols} />}
          </section>
        ) : null,
      )}
      {!rows.length && <p className="text-[#a3acbb]">No {MARKET_BY_KEY[market]?.label} props yet — upload projections or pick another market. <TeamLogo /></p>}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="p-8">Loading…</div>}>
      <Lab />
    </Suspense>
  );
}

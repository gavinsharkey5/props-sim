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
import { findEdges, groupByPlayer, overlapClusters, type EdgeOpp } from "@/lib/edges";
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

// ---------- dense pieces ----------
const leanShort = (r: Row) => (r.e.market.binary ? (r.over ? "Yes" : "No") : `${r.over ? "O" : "U"} ${fmtLine(r.e.line)}`);
const projTxt = (r: Row) => (r.proj == null ? "—" : r.e.market.binary ? `${(r.proj * 100).toFixed(0)}%` : r.proj.toFixed(1));
const NameProj = ({ r, avatar = true }: { r: Row; avatar?: boolean }) => (
  <div className="flex min-w-0 items-center gap-2">
    {avatar && <Headshot name={r.e.player.name} color={r.e.team.color} size={26} src={r.e.player.headshot} />}
    <span className="truncate text-[14px] font-semibold text-white">{r.e.player.name}</span>
    <span className="shrink-0 rounded bg-[#232836] px-1.5 text-[12px] font-semibold tabular-nums leading-5 text-[#e8eaee]" title="Projection">{projTxt(r)}</span>
  </div>
);
/** play on top, edge directly underneath */
const PlayEdge = ({ r, short }: { r: Row; short?: boolean }) => (
  <div className="leading-tight">
    <div className={cx("whitespace-nowrap text-[14px] font-bold", r.over ? "text-[#4ade80]" : "text-[#f87171]")}>{short ? leanShort(r) : r.lean}</div>
    <div className={cx("text-[12px] font-semibold tabular-nums", edgeText(r.edge))}>{formatPct(r.edge)}</div>
  </div>
);
const PriceEdge = ({ odds, edge, best }: { odds: number; edge: number | null; best?: boolean }) => (
  <div className="leading-tight">
    <div className={cx("text-[14px] tabular-nums", best ? "font-bold text-[#4ade80]" : "text-[#e8eaee]")}>{formatOdds(odds)}</div>
    <div className={cx("text-[11px] tabular-nums", edgeText(edge))}>{formatPct(edge)}</div>
  </div>
);
const TH = ({ children, className }: { children?: React.ReactNode; className?: string }) => (
  <th className={cx("sticky top-0 whitespace-nowrap border-b border-[#2c313d] bg-[#161920] px-2.5 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-[#a3acbb]", className)}>{children}</th>
);
const BookTH = ({ k }: { k: string }) => (
  <TH className="text-center"><span className="inline-flex justify-center normal-case"><BookBadge book={k} size="xs" className="text-[11px] font-semibold text-white" /></span></TH>
);

// ---------- 1. Dense Sheet ----------
function V1({ rows, bookCols }: { rows: Row[]; bookCols: string[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[#2c313d] bg-[#101216]">
      <table className="w-full border-separate border-spacing-0">
        <thead><tr><TH>Player · Proj</TH><TH>Play · Edge</TH><TH>Best</TH>{bookCols.map((k) => <BookTH key={k} k={k} />)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.e.prop.id} className="hover:bg-[#161920]">
              <td className="border-b border-[#1d212a] px-2.5 py-1.5"><NameProj r={r} /></td>
              <td className="border-b border-[#1d212a] px-2.5"><PlayEdge r={r} short /></td>
              <td className="whitespace-nowrap border-b border-[#1d212a] px-2.5">{r.best && <span className="flex items-center gap-1.5"><b className="text-[14px] tabular-nums text-white">{formatOdds(r.best.odds)}</b><BookBadge book={r.best.book} size="xs" className="[&>span:last-child]:hidden" /></span>}</td>
              {bookCols.map((k) => {
                const b = r.books.find((x) => x.book === k);
                return <td key={k} className="border-b border-[#1d212a] px-2 text-center" style={{ background: tint(b?.edge ?? null) }}>{b ? <PriceEdge odds={b.odds} edge={b.edge} best={r.best?.book === k} /> : <span className="text-[#4b5260]">·</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- 2. Unabated-Style, Lean Highlighted ----------
function V2({ rows, bookCols }: { rows: Row[]; bookCols: string[] }) {
  const sideCell = (r: Row, k: string) => {
    const b = r.e.books.find((x) => x.book === k && x.line === r.e.line);
    if (!b) return <span className="text-[#4b5260]">·</span>;
    const line = (o: boolean) => {
      const odds = o ? b.over : b.under;
      const edge = (o ? b.edgeOver : b.edgeUnder) ?? null;
      const lean = o === r.over;
      return (
        <div className={cx("flex items-center justify-between gap-2 px-2 py-0.5", !lean && "opacity-40")} style={{ background: lean ? tint(edge) : undefined }}>
          <span className="text-[11px] text-[#a3acbb]">{o ? "O" : "U"}</span>
          <span className="text-[13px] tabular-nums text-white">{formatOdds(odds)}</span>
        </div>
      );
    };
    return <div className="leading-tight">{line(true)}{line(false)}</div>;
  };
  return (
    <div className="overflow-x-auto rounded-xl border border-[#2c313d] bg-[#101216]">
      <table className="w-full border-separate border-spacing-0">
        <thead><tr><TH>Player · Proj</TH><TH>Line</TH><TH>Play · Edge</TH>{bookCols.map((k) => <BookTH key={k} k={k} />)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.e.prop.id}>
              <td className="border-b border-[#1d212a] px-2.5 py-1.5"><NameProj r={r} /><div className="pl-[34px] text-[11px] text-[#a3acbb]">{r.e.team.abbr} {r.e.game.homeId === r.e.team.id ? "vs" : "@"} {r.e.opp.abbr} · {fmtTime(r.e.game.start)}</div></td>
              <td className="border-b border-[#1d212a] px-2.5 text-[14px] font-semibold tabular-nums text-white">{fmtLine(r.e.line)}</td>
              <td className="border-b border-[#1d212a] px-2.5"><PlayEdge r={r} /></td>
              {bookCols.map((k) => <td key={k} className="min-w-[86px] border-b border-[#1d212a] p-0">{sideCell(r, k)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- 3. Grouped By Game ----------
function V3({ rows }: { rows: Row[] }) {
  const games = Array.from(new Set(rows.map((r) => r.e.game.id)));
  return (
    <div className="space-y-3">
      {games.map((gid) => {
        const gr = rows.filter((r) => r.e.game.id === gid);
        const g = gr[0].e.game;
        const home = gr[0].e.team.id === g.homeId ? gr[0].e.team : gr[0].e.opp;
        const away = gr[0].e.team.id === g.homeId ? gr[0].e.opp : gr[0].e.team;
        return (
          <div key={gid} className="overflow-hidden rounded-xl border border-[#2c313d] bg-[#101216]">
            <div className="flex items-center gap-2 border-b border-[#2c313d] bg-[#161920] px-3 py-2 text-[13px] font-semibold text-white">
              <TeamLogo team={away} size={18} /> {away.abbr} @ <TeamLogo team={home} size={18} /> {home.abbr}
              <span className="font-normal text-[#a3acbb]">· {fmtTime(g.start)} · Spread {g.spread > 0 ? `+${g.spread}` : g.spread} · Total {g.total}</span>
            </div>
            <table className="w-full">
              <tbody>
                {gr.map((r) => (
                  <tr key={r.e.prop.id} className="border-b border-[#1d212a] last:border-0">
                    <td className="w-[34%] px-3 py-1.5"><NameProj r={r} /></td>
                    <td className="w-[14%] px-2"><PlayEdge r={r} short /></td>
                    <td className="w-[16%] whitespace-nowrap px-2">{r.best && <span className="flex items-center gap-1.5"><b className="text-[14px] tabular-nums text-white">{formatOdds(r.best.odds)}</b><BookBadge book={r.best.book} size="xs" className="text-[11px] text-[#c7cdd8]" /></span>}</td>
                    <td className="px-2 text-[12px] text-[#a3acbb]">
                      {r.books.slice(1, 5).map((b) => <span key={b.book} className="mr-3 whitespace-nowrap"><BookBadge book={b.book} size="xs" className="mr-1 [&>span:last-child]:hidden" /><span className="tabular-nums text-[#e8eaee]">{formatOdds(b.odds)}</span></span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

// ---------- 4. Edge List (one line per play) ----------
function V4({ rows }: { rows: Row[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#2c313d] bg-[#101216]">
      {rows.map((r) => (
        <div key={r.e.prop.id} className="grid grid-cols-[4px_minmax(230px,1.3fr)_110px_150px_1fr] items-center gap-3 border-b border-[#1d212a] pr-3 last:border-0">
          <span className="h-full min-h-[44px]" style={{ background: (r.edge ?? 0) >= 0.2 ? "#22c55e" : (r.edge ?? 0) >= 0.1 ? "#16a34a88" : "#2c313d" }} />
          <NameProj r={r} />
          <PlayEdge r={r} short />
          <span className="flex items-center gap-1.5 whitespace-nowrap">{r.best && <><b className="text-[14px] tabular-nums text-white">{formatOdds(r.best.odds)}</b><BookBadge book={r.best.book} size="xs" className="text-[11px] text-[#c7cdd8]" /></>}</span>
          <span className="truncate text-[12px] text-[#a3acbb]">Fair {formatOdds(r.fair)} · {r.books.length} Books · Next {r.books[1] ? `${formatOdds(r.books[1].odds)} ${BOOK_BY_KEY[r.books[1].book]?.name}` : "—"}</span>
        </div>
      ))}
    </div>
  );
}

// ---------- 5. Spreadsheet ----------
function V5({ rows, bookCols }: { rows: Row[]; bookCols: string[] }) {
  const td = "border border-[#232733] px-2 py-1 text-[13px] tabular-nums";
  return (
    <div className="overflow-x-auto rounded-md border border-[#2c313d] bg-[#0d0f12] font-mono">
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-[#161920] text-[11px] font-semibold uppercase text-[#a3acbb]">
            <th className={cx(td, "text-left font-sans")}>Player</th><th className={cx(td, "text-right")}>Proj</th><th className={cx(td, "text-left")}>Play / Edge</th><th className={cx(td, "text-right")}>Fair</th>
            {bookCols.map((k) => <th key={k} className={cx(td, "text-center font-sans normal-case")}>{BOOK_BY_KEY[k]?.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.e.prop.id} className={i % 2 ? "bg-[#111419]" : ""}>
              <td className={cx(td, "font-sans font-semibold text-white")}>{r.e.player.name} <span className="font-normal text-[#a3acbb]">{r.e.team.abbr}</span></td>
              <td className={cx(td, "text-right text-white")}>{projTxt(r)}</td>
              <td className={td}><span className={r.over ? "text-[#4ade80]" : "text-[#f87171]"}>{leanShort(r)}</span><div className={cx("text-[11px]", edgeText(r.edge))}>{formatPct(r.edge)}</div></td>
              <td className={cx(td, "text-right text-[#c7cdd8]")}>{formatOdds(r.fair)}</td>
              {bookCols.map((k) => {
                const b = r.books.find((x) => x.book === k);
                return <td key={k} className={cx(td, "text-center")} style={{ background: tint(b?.edge ?? null) }}>{b ? <><span className={r.best?.book === k ? "font-bold text-[#4ade80]" : "text-[#e8eaee]"}>{formatOdds(b.odds)}</span><div className={cx("text-[10px]", edgeText(b.edge))}>{formatPct(b.edge)}</div></> : ""}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


// ---------- 6. Best Play Per Player (overlap-aware, all markets) ----------
function V6({ evals, minEdge }: { evals: EvalProp[]; minEdge: number }) {
  const settings = useApp((s) => s.settings);
  const prefs = useApp((s) => s.edgePrefs);
  const players = useMemo(() => {
    const opps = findEdges(evals, {
      myBooks: settings.myBooks, threshold: minEdge, includeAlts: prefs.includeAlts, kellyMult: settings.kellyFraction,
      minLiquidity: prefs.minLiquidity ?? 10, minOdds: prefs.minOdds ?? -400, maxOdds: prefs.maxOdds ?? 300, requireAgree: prefs.requireAgree ?? true,
    });
    return groupByPlayer(opps).map((pl) => {
      // clusters of overlapping plays (same direction on a shared stat); singletons are independent plays
      const seen = new Set<string>();
      const groups: EdgeOpp[][] = [];
      for (const c of overlapClusters(pl.opps)) { c.sort((a, b) => b.edge - a.edge); c.forEach((o) => seen.add(o.key)); groups.push(c); }
      for (const o of pl.opps) if (!seen.has(o.key)) groups.push([o]);
      groups.sort((a, b) => b[0].edge - a[0].edge);
      return { pl, groups };
    });
  }, [evals, minEdge, settings, prefs]);

  if (!players.length) return <p className="text-[14px] text-[#a3acbb]">No plays at {minEdge}%+ — lower the min edge above.</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-[#2c313d] bg-[#101216]">
      {players.map(({ pl, groups }) => {
        const e = pl.e;
        return (
          <div key={pl.playerId} className="grid grid-cols-[minmax(240px,300px)_1fr] gap-4 border-b border-[#1d212a] px-4 py-3 last:border-0">
            <div className="flex items-center gap-3">
              <Headshot name={e.player.name} color={e.team.color} size={34} src={e.player.headshot} />
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold text-white">{e.player.name}</div>
                <div className="text-[12px] text-[#a3acbb]">{e.team.abbr} {e.game.homeId === e.team.id ? "vs" : "@"} {e.opp.abbr} · {fmtTime(e.game.start)}</div>
              </div>
            </div>
            <div className="space-y-2">
              {groups.map((g, gi) => {
                const best = g[0];
                const over = best.side === "over";
                const proj = best.e.projection;
                return (
                  <div key={best.key} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className={cx("w-24 shrink-0 text-[11px] font-semibold uppercase tracking-wider", gi === 0 ? "text-[#4ade80]" : "text-[#a3acbb]")}>{gi === 0 ? "★ Best Play" : "Also (Separate)"}</span>
                    <div className="leading-tight">
                      <div className="flex items-baseline gap-2">
                        <span className={cx("text-[15px] font-bold", over ? "text-[#4ade80]" : "text-[#f87171]")}>{best.label}</span>
                        <span className="rounded bg-[#232836] px-1.5 text-[12px] font-semibold tabular-nums text-[#e8eaee]">Proj {proj == null ? "—" : best.e.market.binary ? `${(proj * 100).toFixed(0)}%` : proj.toFixed(1)}</span>
                      </div>
                      <div className={cx("text-[13px] font-bold tabular-nums", edgeText(best.edge))}>{formatPct(best.edge)}</div>
                    </div>
                    <span className="flex items-center gap-1.5 whitespace-nowrap"><b className="text-[15px] tabular-nums text-white">{formatOdds(best.odds)}</b><BookBadge book={best.book} size="sm" className="text-[12px] text-[#c7cdd8]" /></span>
                    {g.length > 1 && (
                      <span className="text-[12px] text-[#a3acbb]">
                        Beats {g.length - 1} overlapping:{" "}
                        {g.slice(1).map((o, i) => (
                          <span key={o.key} className="whitespace-nowrap">{i ? " · " : ""}<span className="text-[#c7cdd8]">{o.label}</span> <span className="tabular-nums">{formatPct(o.edge)}</span></span>
                        ))}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const NAMES = ["", "1 · Dense Sheet", "2 · Unabated-Style (Lean Highlighted)", "3 · Grouped By Game", "4 · Edge List", "5 · Spreadsheet", "6 · Best Play Per Player (All Markets, Overlaps Resolved)"];

function Lab() {
  const sport = useApp((s) => s.sport);
  const v = Number(useSearchParams().get("v") ?? 0);
  const { evals, loading } = useEvaluated(sport);
  const markets = marketsFor(sport).filter((m) => evals.some((e) => e.market.key === m.key && !e.prop.alt));
  const [market, setMarket] = useState("pts");
  const [minEdge, setMinEdge] = useState(useApp.getState().edgePrefs.threshold);
  const rows = useMemo(() => toRows(evals, market).slice(0, 15), [evals, market]);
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
        <label className="flex h-9 items-center gap-2 rounded-lg border border-[#2c313d] px-3 text-[13px] text-[#a3acbb]">Min Edge (Design 6)
          <input type="number" value={minEdge} onChange={(e) => setMinEdge(Math.max(0, +e.target.value || 0))} className="w-12 bg-transparent font-semibold text-white outline-none" />%
        </label>
        <span className="text-[13px] text-[#a3acbb]">Top 15 by edge · live prices · {sport}</span>
      </div>
      {[V1, V2, V3, V4, V5].map((C, i) =>
        show(i + 1) ? (
          <section key={i} className="space-y-3">
            <h2 className="text-[17px] font-bold text-white">{NAMES[i + 1]}</h2>
            {i === 0 ? <V1 rows={rows} bookCols={bookCols} /> : <C rows={rows} bookCols={bookCols} />}
          </section>
        ) : null,
      )}
      {show(6) && (
        <section className="space-y-3">
          <h2 className="text-[17px] font-bold text-white">{NAMES[6]}</h2>
          <V6 evals={evals} minEdge={minEdge} />
        </section>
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

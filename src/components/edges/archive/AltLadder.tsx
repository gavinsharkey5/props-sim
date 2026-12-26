"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, kellyFraction, probToAmerican } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import type { EvalProp, Side } from "@/lib/evaluate";
import { PickButton } from "../common";
import { BookBadge, Headshot, cx, fmtDay, fmtLine, fmtTime } from "../../ui";

interface Step {
  e: EvalProp;
  side: Side;
  line: number;
  alt: boolean;
  book: string;
  odds: number;
  edge: number;
  p: number;
  books: number; // how many of the user's books post this line/side
}
interface Ladder { key: string; e: EvalProp; side: Side; steps: Step[] }
interface PlayerLadders { id: string; e: EvalProp; ladders: Ladder[]; best: number; count: number }

/** Every line (main + alts) at or above the alt edge floor, grouped player → market/side → ladder of lines. */
export default function AltLadder({ evals }: { evals: EvalProp[] }) {
  const { altPrefs: ap, setAltPrefs, settings } = useApp();
  const fmt = settings.oddsFormat;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const players = useMemo(() => {
    const steps = new Map<string, Step>(); // player|market|side|line -> best price
    for (const e of evals) {
      for (const side of ["over", "under"] as Side[]) {
        for (const b of e.books) {
          if (!settings.myBooks.includes(b.book)) continue;
          if (b.liquidity != null && b.liquidity < 10) continue;
          const odds = side === "over" ? b.over : b.under;
          const edge = side === "over" ? b.edgeOver : b.edgeUnder;
          const p = side === "over" ? b.pOver : b.pUnder;
          if (odds == null || edge == null || p == null) continue;
          if (edge * 100 < ap.threshold || p * 100 < ap.minProb || odds < ap.minOdds || odds > ap.maxOdds) continue;
          if (ap.requireAgree && e.projection != null && !e.market.binary && (side === "over" ? e.projection <= b.line : e.projection >= b.line)) continue;
          const k = `${e.player.id}|${e.market.key}|${side}|${b.line}`;
          const cur = steps.get(k);
          if (!cur) steps.set(k, { e, side, line: b.line, alt: !!e.prop.alt, book: b.book, odds, edge, p, books: 1 });
          else {
            cur.books++;
            if (odds > cur.odds) Object.assign(cur, { book: b.book, odds, edge, p });
          }
        }
      }
    }
    const ladders = new Map<string, Ladder>();
    for (const s of steps.values()) {
      const k = `${s.e.player.id}|${s.e.market.key}|${s.side}`;
      const l = ladders.get(k) ?? { key: k, e: s.e, side: s.side, steps: [] };
      l.steps.push(s);
      ladders.set(k, l);
    }
    const by = new Map<string, PlayerLadders>();
    for (const l of ladders.values()) {
      l.steps.sort((a, b) => (l.side === "over" ? a.line - b.line : b.line - a.line));
      const id = l.e.player.id;
      const pl = by.get(id) ?? { id, e: l.e, ladders: [], best: 0, count: 0 };
      pl.ladders.push(l);
      pl.count += l.steps.length;
      pl.best = Math.max(pl.best, ...l.steps.map((s) => s.edge));
      by.set(id, pl);
    }
    for (const pl of by.values()) pl.ladders.sort((a, b) => Math.max(...b.steps.map((s) => s.edge)) - Math.max(...a.steps.map((s) => s.edge)));
    return [...by.values()].sort((a, b) => b.best - a.best);
  }, [evals, settings.myBooks, ap]);

  const toOpp = (s: Step): EdgeOpp => ({
    key: `${s.e.prop.id}|${s.side}|${s.line}`, e: s.e, side: s.side, line: s.line, book: s.book, odds: s.odds, edge: s.edge, p: s.p,
    kelly: kellyFraction(s.odds, s.p) * settings.kellyFraction, altCount: 0, label: oppLabel(s.e, s.side, s.line), bookCount: s.books,
  });
  const total = players.reduce((a, p) => a + p.count, 0);
  const num = "w-14 bg-transparent font-semibold outline-none";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5">
          <span className="text-muted">Min edge</span>
          <input type="number" min={0} step={0.5} value={ap.threshold} onChange={(e) => setAltPrefs({ threshold: Math.max(0, +e.target.value || 0) })} className="w-12 bg-transparent font-semibold outline-none" />%
        </label>
        <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5" title="Only prices inside this odds range">
          <span className="text-muted">Odds</span>
          <input type="number" step={25} value={ap.minOdds} onChange={(e) => setAltPrefs({ minOdds: +e.target.value || -400 })} className={num} />
          <span className="text-dim">to</span>
          <input type="number" step={50} value={ap.maxOdds} onChange={(e) => setAltPrefs({ maxOdds: +e.target.value || 600 })} className={num} />
        </label>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5" title="Hide long shots: minimum fair chance the bet wins">
          <span className="text-muted">Min hit chance</span>
          <input type="number" min={0} max={100} step={5} value={ap.minProb} onChange={(e) => setAltPrefs({ minProb: Math.max(0, +e.target.value || 0) })} className="w-10 bg-transparent font-semibold outline-none" />%
        </label>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-muted" title="Only lines where your projection is on the bet's side">
          <input type="checkbox" className="accent-green-500" checked={ap.requireAgree} onChange={(e) => setAltPrefs({ requireAgree: e.target.checked })} /> Projection agrees
        </label>
        <span className="ml-auto text-muted">{players.length} players · {total} lines</span>
      </div>

      {!players.length ? (
        <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">No lines at {ap.threshold}%+ inside these filters. Try a wider odds range or a lower hit chance.</div>
      ) : (
        <div className="flex max-w-[1000px] flex-col gap-2">
          {players.map((pl) => {
            const p = pl.e;
            const closed = collapsed.has(pl.id);
            return (
              <section key={pl.id} className="overflow-hidden rounded-xl border border-line bg-panel">
                <header
                  onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(pl.id)) n.delete(pl.id); else n.add(pl.id); return n; })}
                  className="flex cursor-pointer select-none items-center gap-3 px-4 py-2.5 hover:bg-panel-2/60"
                >
                  <span className={cx("w-3 text-[11px] text-dim transition-transform", !closed && "rotate-90")}>▶</span>
                  <Headshot name={p.player.name} color={p.team.color} size={36} src={p.player.headshot} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/player/${p.player.id}`} onClick={(ev) => ev.stopPropagation()} className="text-[16px] font-semibold text-strong hover:text-pos">{p.player.name}</Link>
                    <div className="text-[12px] text-muted">{p.player.pos && `${p.player.pos} · `}{p.team.abbr} {p.game.homeId === p.team.id ? "vs" : "@"} {p.opp.abbr} · {fmtDay(p.game.start)} {fmtTime(p.game.start)}</div>
                  </div>
                  <span className="text-[12px] font-semibold text-pos">Up to {formatPct(pl.best)}</span>
                  <span className="text-[12px] text-dim">{pl.count} line{pl.count > 1 ? "s" : ""}</span>
                </header>
                {!closed && (
                  <table className="w-full table-fixed text-[14px]">
                    <colgroup><col /><col className="w-14" /><col className="w-28" /><col className="w-16" /><col className="w-20" /><col className="w-24" /><col className="w-[188px]" /><col className="w-[96px]" /></colgroup>
                    <thead>
                      <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-dim">
                        <th className="px-4 py-1.5 font-semibold">Market</th>
                        <th className="px-2 text-right font-semibold">Proj</th>
                        <th className="px-2 font-semibold">Bet</th>
                        <th className="px-2 text-right font-semibold">Hit</th>
                        <th className="px-2 text-right font-semibold">Fair</th>
                        <th className="px-2 text-right font-semibold">Edge</th>
                        <th className="px-4 font-semibold">Price</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {pl.ladders.map((l) => {
                        const top = l.steps.reduce((a, b) => (b.edge > a.edge ? b : a));
                        const over = l.side === "over";
                        return l.steps.map((s, i) => (
                          <tr key={`${l.key}|${s.line}`} className={cx(i === 0 ? "border-t border-line" : "border-t border-line/30")}>
                            <td className="truncate px-4 py-1.5">
                              {i === 0 ? <span className="font-medium text-strong">{l.e.market.label}</span> : <span className="pl-3 text-dim">↳</span>}
                              {!s.alt && <span className="ml-2 rounded bg-panel-2 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">Main</span>}
                            </td>
                            <td className="px-2 text-right tabular-nums text-fg">{i === 0 && l.e.projection != null ? (l.e.market.binary ? `${(l.e.projection * 100).toFixed(0)}%` : l.e.projection.toFixed(1)) : ""}</td>
                            <td className="px-2">
                              <span className={cx("whitespace-nowrap font-semibold", over ? "text-pos" : "text-neg")}>
                                {s === top && <span className="mr-1 text-yellow-400">★</span>}
                                {l.e.market.binary ? (over ? "Yes" : "No") : `${over ? "Over" : "Under"} ${fmtLine(s.line)}`}
                              </span>
                            </td>
                            <td className="px-2 text-right tabular-nums text-muted">{(s.p * 100).toFixed(0)}%</td>
                            <td className="px-2 text-right tabular-nums text-muted">{formatOdds(probToAmerican(s.p), fmt)}</td>
                            <td className="px-2 text-right"><span className={cx("font-bold tabular-nums", s.edge >= 0.3 ? "text-up" : "text-fg")}>{formatPct(s.edge)}</span></td>
                            <td className="px-4">
                              <span className="flex items-center gap-2 whitespace-nowrap">
                                <span className="w-12 text-right text-[15px] font-bold tabular-nums text-strong">{formatOdds(s.odds, fmt)}</span>
                                <BookBadge book={s.book} size="sm" className="text-[13px] text-fg" />
                              </span>
                            </td>
                            <td className="pr-3 text-right"><PickButton o={toOpp(s)} compact /></td>
                          </tr>
                        ));
                      })}
                    </tbody>
                  </table>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

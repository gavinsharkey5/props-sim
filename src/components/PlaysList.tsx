"use client";
import { useMemo } from "react";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import { marketStats } from "@/lib/markets";
import type { EvalProp, Side } from "@/lib/evaluate";
import { PickButton } from "./edges/common";
import { BookBadge, Headshot, TeamLogo, cx, fmtLine, fmtTime } from "./ui";

const NONE: string[] = [];

interface BookPx { book: string; odds: number; edge: number }
export interface Play { e: EvalProp; side: Side; line: number; edge: number; p: number; books: BookPx[]; main?: number /* the main line, when this is an alt */ }

/**
 * Every play at or above the edge floor, one per bet a player can make: when a player's markets share a stat
 * (Points vs Pts+Reb+Ast) or a bet group (Rush Yards vs Rush Attempts, Rec Yards vs Receptions, Pass Yards vs
 * Completions) only the highest edge survives; unrelated markets (Points and Steals, Rec Yards and ATD) both stay.
 * Anytime TD "Yes" uses its own floor (`atdFloor`; left out when null). Double/triple-doubles (not yet verified) are left out.
 */
export function collectPlays(
  evals: EvalProp[],
  o: { myBooks: string[]; floor: number; alts: boolean; altsOnly?: boolean; minOdds?: number | null; maxOdds?: number | null; maxEdge?: number | null; atdFloor?: number | null },
): Play[] {
  const best = new Map<string, Play>(); // player|market|side -> best line
  const mainLine = new Map<string, number>(); // player|market -> main line
  for (const e of evals) if (!e.prop.alt) mainLine.set(`${e.player.id}|${e.market.key}`, e.line);
  for (const e of evals) {
    const atd = e.market.key === "anytime_td";
    if ((atd && o.atdFloor == null) || e.market.model.type === "multiDouble") continue; // DD/TD not yet verified against Unabated
    if (!o.alts && !o.altsOnly && e.prop.alt) continue;
    const ml = mainLine.get(`${e.player.id}|${e.market.key}`) ?? (e.prop.alt ? null : e.line);
    for (const side of (atd ? ["over"] : ["over", "under"]) as Side[]) {
      const floor = atd ? o.atdFloor! : o.floor;
      const byLine = new Map<number, BookPx[]>();
      let p: Record<number, number> = {};
      for (const b of e.books) {
        if (!o.myBooks.includes(b.book)) continue;
        const isAlt = b.line !== ml;
        if (o.altsOnly ? !isAlt : !o.alts && b.line !== e.line) continue;
        if (b.liquidity != null && b.liquidity < 10) continue;
        const odds = side === "over" ? b.over : b.under, edge = side === "over" ? b.edgeOver : b.edgeUnder;
        const pp = side === "over" ? b.pOver : b.pUnder;
        if (odds == null || edge == null || pp == null) continue;
        if (edge < floor || (o.maxEdge != null && edge > o.maxEdge)) continue;
        if ((o.minOdds != null && odds < o.minOdds) || (!atd && o.maxOdds != null && odds > o.maxOdds)) continue; // long-shot ATD prices are the point
        byLine.set(b.line, [...(byLine.get(b.line) ?? []), { book: b.book, odds, edge }]);
        p = { ...p, [b.line]: pp };
      }
      for (const [line, books] of byLine) {
        books.sort((a, b) => b.edge - a.edge || b.odds - a.odds);
        const k = `${e.player.id}|${e.market.key}|${side}`;
        const cur = best.get(k);
        const main = mainLine.get(`${e.player.id}|${e.market.key}`);
        if (!cur || books[0].edge > cur.edge) best.set(k, { e, side, line, edge: books[0].edge, p: p[line], books, main: main != null && main !== line ? main : undefined });
      }
    }
  }
  // one play per overlapping group, highest edge wins
  const byPlayer = new Map<string, Play[]>();
  for (const pl of best.values()) byPlayer.set(pl.e.player.id, [...(byPlayer.get(pl.e.player.id) ?? []), pl]);
  const out: Play[] = [];
  for (const list of byPlayer.values()) {
    list.sort((a, b) => b.edge - a.edge);
    const kept: Play[] = [];
    for (const pl of list) {
      const st = betStats(pl.e);
      if (kept.some((k) => k.e.market.key === pl.e.market.key || betStats(k.e).some((s) => st.includes(s)))) continue;
      kept.push(pl);
    }
    out.push(...kept);
  }
  return out.sort((a, b) => b.edge - a.edge);
}

/** NFL/CFB bet groups: volume and yardage on the same touches are one bet. ATD stands alone. */
const SAME_BET: Record<string, string> = { rush_att: "rush_yds", rec: "rec_yds", pass_cmp: "pass_yds" };
const betStats = (e: EvalProp) => marketStats(e.market).map((s) => SAME_BET[s] ?? s);

const edgeCls = (x: number) => (x >= 0.5 ? "text-up" : "text-pos");

export default function PlaysList({ evals, fmt }: { evals: EvalProp[]; fmt: OddsFormat }) {
  const floorPct = useApp((s) => s.edgePrefs.threshold);
  const setEdgePrefs = useApp((s) => s.setEdgePrefs);
  const alts = useApp((s) => s.grid.playsAlts ?? true); // alt ladders on unless switched off
  const setGrid = useApp((s) => s.setGrid);
  const allMyBooks = useApp((s) => s.settings.myBooks);
  const hidden = useApp((s) => s.grid.pvHiddenBooks) ?? NONE;
  const minOdds = useApp((s) => s.grid.pvMinOdds ?? null);
  const maxOdds = useApp((s) => s.grid.pvMaxOdds ?? null);
  const maxEdgePct = useApp((s) => s.grid.pvMaxEdge ?? null);
  const kellyMult = useApp((s) => s.settings.kellyFraction);
  const sport = useApp((s) => s.sport);
  const atdPct = useApp((s) => s.edgePrefs.atdThreshold ?? 1);
  const showFair = useApp((s) => !!s.grid.playsFair);
  const football = sport !== "NBA";
  const myBooks = useMemo(() => allMyBooks.filter((b) => !hidden.includes(b)), [allMyBooks, hidden]);

  const altMax = useApp((s) => s.grid.playsAltMax ?? 400);
  const plays = useMemo(
    () => collectPlays(evals, { myBooks, floor: floorPct / 100, alts: false, minOdds, maxOdds, maxEdge: maxEdgePct == null ? null : maxEdgePct / 100, atdFloor: football ? atdPct / 100 : null }),
    [evals, myBooks, floorPct, minOdds, maxOdds, maxEdgePct, football, atdPct],
  );
  const altPlays = useMemo(
    () => (alts ? collectPlays(evals, { myBooks, floor: floorPct / 100, alts: false, altsOnly: true, minOdds, maxOdds: Math.min(maxOdds ?? Infinity, altMax), maxEdge: maxEdgePct == null ? null : maxEdgePct / 100 }) : []),
    [evals, myBooks, floorPct, alts, minOdds, maxOdds, altMax, maxEdgePct],
  );
  const players = new Set(plays.map((p) => p.e.player.id)).size;

  const toOpp = (pl: Play): EdgeOpp => ({
    key: `${pl.e.prop.id}|${pl.side}|${pl.line}`, e: pl.e, side: pl.side, line: pl.line, book: pl.books[0].book, odds: pl.books[0].odds,
    edge: pl.edge, p: pl.p, kelly: kellyFraction(pl.books[0].odds, pl.p) * kellyMult, altCount: 0, label: oppLabel(pl.e, pl.side, pl.line), bookCount: pl.books.length,
  });

  return (
    <div className="max-w-[1200px]">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="text-[15px] font-semibold text-strong">
          {plays.length} play{plays.length === 1 ? "" : "s"} <span className="font-normal text-muted">· {players} player{players === 1 ? "" : "s"}</span>
        </div>
        <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted">
          Edge ≥
          <input type="number" step={0.5} min={0} value={floorPct} onChange={(e) => setEdgePrefs({ threshold: Math.max(0, +e.target.value || 0) })} className="w-8 bg-transparent text-right font-semibold text-fg outline-none" /><span>%</span>
        </label>
        {football && (
          <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted" title="Anytime TD Yes has its own edge floor">
            ATD ≥
            <input type="number" step={0.5} min={0} value={atdPct} onChange={(e) => setEdgePrefs({ atdThreshold: Math.max(0, +e.target.value || 0) })} className="w-8 bg-transparent text-right font-semibold text-fg outline-none" /><span>%</span>
          </label>
        )}
        <div className="flex h-9 items-center rounded-lg border border-line bg-panel p-0.5 text-[13px]" title="Show the edge or the fair odds">
          {([[false, "Edge %"], [true, "Fair odds"]] as const).map(([v, l]) => (
            <button key={l} onClick={() => setGrid({ playsFair: v })} className={cx("h-full rounded-md px-3 font-semibold", showFair === v ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>{l}</button>
          ))}
        </div>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted">
          <input type="checkbox" checked={alts} onChange={(e) => setGrid({ playsAlts: e.target.checked })} className="accent-[var(--color-pos)]" />
          Show alt lines
        </label>
        <span className="text-[12px] text-dim">One play per bet: overlapping markets (Points vs PRA) show only the best edge. Double/triple-doubles are left out.{football ? " Anytime TD uses its own floor." : ""}</span>
      </div>

      {plays.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel px-6 py-10 text-center text-sm text-muted">
          No plays at {floorPct}%+ edge{football ? ` (ATD ${atdPct}%+)` : ""} right now{evals.some((e) => e.fair) ? "" : " (load a projection set to price props)"}.
        </div>
      ) : (
        <PlaysTable plays={plays} fmt={fmt} showFair={showFair} toggleFair={() => setGrid({ playsFair: !showFair })} toOpp={toOpp} />
      )}

      {alts && (
        <div className="mt-8">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="text-[15px] font-semibold text-strong">
              Alt lines <span className="font-normal text-muted">· {altPlays.length} play{altPlays.length === 1 ? "" : "s"}</span>
            </div>
            <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted" title="Leave out long ladder rungs priced above this">
              Odds up to +
              <input type="number" step={50} min={100} value={altMax} onChange={(e) => setGrid({ playsAltMax: Math.max(100, +e.target.value || 100) })} className="w-12 bg-transparent text-right font-semibold text-fg outline-none" />
            </label>
            <span className="text-[12px] text-dim">Alt rungs at {floorPct}%+ edge, best one per player and bet. The main-line play above is kept separately.</span>
          </div>
          {altPlays.length === 0 ? (
            <div className="rounded-xl border border-line bg-panel px-6 py-6 text-center text-sm text-muted">No alt lines at {floorPct}%+ edge up to +{altMax}.</div>
          ) : (
            <PlaysTable plays={altPlays} fmt={fmt} showFair={showFair} toggleFair={() => setGrid({ playsFair: !showFair })} toOpp={toOpp} />
          )}
        </div>
      )}
    </div>
  );
}

function PlaysTable({ plays, fmt, showFair, toggleFair, toOpp }: { plays: Play[]; fmt: OddsFormat; showFair: boolean; toggleFair: () => void; toOpp: (pl: Play) => EdgeOpp }) {
  const th = "px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-dim";
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[14px]">
        <thead>
          <tr className="text-left">
            <th className={cx(th, "w-10 text-center")}>#</th>
            <th className={th}>Player</th>
            <th className={cx(th, "text-center")}>Team</th>
            <th className={th}>Market</th>
            <th className={cx(th, "text-center")}>Bet</th>
            <th className={cx(th, "text-center")}>
              <button onClick={toggleFair} className="uppercase tracking-wider hover:text-fg" title="Click to switch between edge and fair odds">{showFair ? "Fair" : "Edge"} ⇄</button>
            </th>
            <th className={th}>Books</th>
            <th className={th} />
          </tr>
        </thead>
        <tbody>
          {plays.map((pl, i) => {
            const bet = pl.e.market.binary ? (pl.side === "over" ? "Yes" : "No") : `${pl.side === "over" ? "o" : "u"}${fmtLine(pl.line)}`;
            const td = "border-t border-line px-4 py-3 align-middle";
            return (
              <tr key={`${pl.e.prop.id}|${pl.side}|${pl.line}`} className="hover:bg-panel-2/60">
                <td className={cx(td, "text-center text-[12px] tabular-nums text-dim")}>{i + 1}</td>
                <td className={td}>
                  <div className="flex items-center gap-3">
                    <Headshot name={pl.e.player.name} color={pl.e.team.color} size={40} src={pl.e.player.headshot} />
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-strong">{pl.e.player.name}</div>
                      <div className="whitespace-nowrap text-[12px] text-dim">
                        {pl.e.player.pos ? `${pl.e.player.pos} · ` : ""}{pl.e.game.homeId === pl.e.team.id ? "vs" : "@"} {pl.e.opp.abbr} · {fmtTime(pl.e.game.start)}
                        {pl.e.projection != null && !pl.e.market.binary && <> · Proj <span className="text-muted">{pl.e.projection.toFixed(1)}</span></>}
                      </div>
                    </div>
                  </div>
                </td>
                <td className={cx(td, "text-center")}>
                  <div className="inline-flex flex-col items-center gap-0.5"><TeamLogo team={pl.e.team} size={26} /><span className="text-[11px] text-dim">{pl.e.team.abbr}</span></div>
                </td>
                <td className={cx(td, "whitespace-nowrap text-fg")}>{pl.e.market.label}{pl.e.prop.alt || pl.line !== pl.e.line ? <span className="ml-1.5 whitespace-nowrap rounded bg-warn/15 px-1.5 py-0.5 text-[10px] font-semibold text-warn" title={pl.main != null ? `Alt line; the main line is ${pl.main}` : "Alt line"}>ALT{pl.main != null ? ` · main ${pl.main}` : ""}</span> : null}</td>
                <td className={cx(td, "text-center text-[15px] font-bold tabular-nums text-strong")}>{bet}</td>
                <td className={cx(td, "text-center text-[16px] font-bold tabular-nums", showFair ? "text-strong" : edgeCls(pl.edge))} title={showFair ? `${formatPct(pl.edge)} edge` : `Fair ${formatOdds(probToAmerican(pl.p), fmt)}`}>
                  {showFair ? formatOdds(probToAmerican(pl.p), fmt) : formatPct(pl.edge)}
                </td>
                <td className={td}>
                  <div className="flex flex-nowrap gap-1.5">
                    {pl.books.slice(0, 4).map((b, j) => (
                      <span key={b.book} title={`${formatPct(b.edge)} edge`} className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1", j === 0 ? "border-pos/50 bg-pos/10" : "border-line bg-panel-2")}>
                        <BookBadge book={b.book} size="xs" iconOnly />
                        <span className="font-semibold tabular-nums text-fg">{formatOdds(b.odds, fmt)}</span>
                      </span>
                    ))}
                    {pl.books.length > 4 && (
                      <span title={pl.books.slice(4).map((b) => `${b.book} ${formatOdds(b.odds, fmt)}`).join(" · ")} className="inline-flex items-center whitespace-nowrap rounded-md border border-line px-2 py-1 text-[12px] text-muted">+{pl.books.length - 4}</span>
                    )}
                  </div>
                </td>
                <td className={cx(td, "w-[80px] text-right")}><PickButton o={toOpp(pl)} compact /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

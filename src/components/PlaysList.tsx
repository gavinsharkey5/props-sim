"use client";
import { useMemo, Fragment } from "react";
import { useApp } from "@/store/app";
import { formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import type { EvalProp } from "@/lib/evaluate";
import { PickButton, PlacedToggle, placedKey, usePlaced } from "./edges/common";
import { SortArrow, SortTh, oddsKey, useSort } from "./sortable";
import { atdStake, isAtdYes } from "@/lib/atd";
import { BookBadge, Headshot, TeamLogo, cx, fmtDay, fmtLine, fmtTime } from "./ui";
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

/** `priced`: something on the slate has fair odds (checked before search and filters, so "no matches" isn't mistaken for "no projections"). */
export default function PlaysList({ evals, fmt, priced }: { evals: EvalProp[]; fmt: OddsFormat; priced: boolean }) {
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
  const allPlays = plays;
  const shownPlays = football ? plays.filter(inGroup) : plays;
  const shownAlts = football ? altPlays.filter(inGroup) : altPlays;
  const players = new Set(shownPlays.map((p) => p.e.player.id)).size;
  const groupLabel = GROUPS.find(([g]) => g === group)?.[1] ?? "";

  const toOpp = (pl: Play): EdgeOpp => ({
    key: `${pl.e.prop.id}|${pl.side}|${pl.line}`, e: pl.e, side: pl.side, line: pl.line, book: pl.books[0].book, odds: pl.books[0].odds,
    edge: pl.edge, p: pl.p, kelly: kellyFraction(pl.books[0].odds, pl.p) * kellyMult, altCount: 0, label: oppLabel(pl.e, pl.side, pl.line), bookCount: pl.books.length,
  });

  const summary = (
    <div className="text-[15px] font-semibold text-strong">
          {football && group !== "all" ? `${groupLabel} · ` : ""}{shownPlays.length} play{shownPlays.length === 1 ? "" : "s"} <span className="font-normal text-muted">· {players} player{players === 1 ? "" : "s"}</span>
        </div>
  );

  return (
    <div className="max-w-[1600px]">
      {football && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Market group" className="flex w-fit flex-wrap items-center gap-1 rounded-xl border border-line bg-panel p-1">
          {GROUPS.filter(([g]) => g !== "other" || counts.other > 0).map(([g, l]) => (
            <button key={g} role="tab" aria-selected={group === g} title="Main-line and alt-line plays" onClick={() => setGrid({ playsGroup: g })}
              className={cx("flex h-9 items-center gap-2 rounded-lg px-4 text-[13.5px] font-semibold transition", group === g ? "bg-panel-2 text-strong ring-1 ring-line-2" : "text-muted hover:bg-panel-2/60 hover:text-fg")}>
              {l}
              <span className={cx("min-w-[22px] rounded-md px-1.5 py-px text-center text-[11.5px] tabular-nums", group === g ? "bg-pos/15 text-pos" : "bg-panel-2 text-dim")}>{counts[g]}</span>
            </button>
          ))}
        </div>
        {summary}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {!football && summary}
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
        <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted" title={`Your 1 unit for ${sport}. Main and alt plays suggest 1u. The bet slip uses it too.`}>
          1u $
          <input type="number" step={5} min={1} value={unit} onChange={(e) => setSettings({ flatStakes: { ...flatStakes, [sport]: Math.max(1, +e.target.value || 1) } })} className="w-10 bg-transparent text-right font-semibold text-fg outline-none" />
        </label>
        <div className="flex h-9 items-center rounded-lg border border-line bg-panel p-0.5 text-[13px]" title="Show the edge or the fair odds">
          {([[false, "Edge %"], [true, "Fair odds"]] as const).map(([v, l]) => (
            <button key={l} onClick={() => setGrid({ playsFair: v })} className={cx("h-full rounded-md px-3 font-semibold", showFair === v ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>{l}</button>
          ))}
        </div>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted">
          <input type="checkbox" checked={alts} onChange={(e) => setGrid({ playsAlts: e.target.checked })} className="accent-[var(--color-pos)]" />
          Show alt lines
        </label>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted" title="Only bets where your projection is on the bet's side of the line">
          <input type="checkbox" checked={agree} onChange={(e) => setGrid({ playsAgree: e.target.checked })} className="accent-[var(--color-pos)]" />
          Projection agrees
        </label>
        <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted" title="Kalshi, Polymarket and exchange prices with less money available than this are ignored">
          Liquidity ≥ $
          <input type="number" step={10} min={0} value={minLiquidity} onChange={(e) => setEdgePrefs({ minLiquidity: Math.max(0, +e.target.value || 0) })} className="w-10 bg-transparent text-right font-semibold text-fg outline-none" />
        </label>
      </div>

      {!priced ? <LoadProjections /> : shownPlays.length === 0 && allPlays.length > 0 ? (
        <div className="rounded-xl border border-line bg-panel px-6 py-10 text-center text-sm text-muted">
          No {groupLabel.toLowerCase()} main-line plays at {floorPct}%+ edge right now.{shownAlts.length ? " See the alt lines below." : ""}
        </div>
      ) : shownPlays.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel px-6 py-10 text-center text-sm text-muted">
          No plays at {floorPct}%+ edge{football ? ` (ATD ${atdPct}%+)` : ""} right now. Try a lower edge{agree ? ", or turn off Projection agrees" : ""}.
        </div>
      ) : (
        <PlaysTable plays={shownPlays} grouped={football && group === "all"} stakeOf={stakeOf} fmt={fmt} showFair={showFair} toggleFair={() => setGrid({ playsFair: !showFair })} toOpp={toOpp} />
      )}

      {alts && priced && (
        <div className="mt-8">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="text-[15px] font-semibold text-strong">
              Alt lines <span className="font-normal text-muted">· {shownAlts.length} play{shownAlts.length === 1 ? "" : "s"}</span>
            </div>
            <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] text-muted" title="Leave out long ladder rungs priced above this">
              Odds up to +
              <input type="number" step={50} min={100} value={altMax} onChange={(e) => setGrid({ playsAltMax: Math.max(100, +e.target.value || 100) })} className="w-12 bg-transparent text-right font-semibold text-fg outline-none" />
            </label>
            <span className="text-[12px] text-dim">Alt rungs at {floorPct}%+ edge, best one per player and bet. The main-line play above is kept separately.</span>
          </div>
          {shownAlts.length === 0 ? (
            <div className="rounded-xl border border-line bg-panel px-6 py-6 text-center text-sm text-muted">No {group !== "all" && football ? `${groupLabel.toLowerCase()} ` : ""}alt lines at {floorPct}%+ edge up to +{altMax}.</div>
          ) : (
            <PlaysTable plays={shownAlts} grouped={football && group === "all"} stakeOf={stakeOf} fmt={fmt} showFair={showFair} toggleFair={() => setGrid({ playsFair: !showFair })} toOpp={toOpp} />
          )}
        </div>
      )}
      <p className="mt-4 text-[12px] text-dim">One play per bet: overlapping markets (Points vs PRA) show only the best edge. Double/triple-doubles are left out.{football ? " Anytime TD uses its own floor." : ""}</p>
    </div>
  );
}

const money = (x: number) => `$${x % 1 ? x.toFixed(2) : x}`;

function PlaysTable({ plays, grouped, stakeOf, fmt, showFair, toggleFair, toOpp }: { plays: Play[]; grouped?: boolean; stakeOf: (pl: Play) => { amt: number; atd: boolean }; fmt: OddsFormat; showFair: boolean; toggleFair: () => void; toOpp: (pl: Play) => EdgeOpp }) {
  const th = "whitespace-nowrap px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-dim";
  const total = plays.reduce((t, pl) => t + stakeOf(pl).amt, 0);
  const isPlaced = usePlaced();
  const rank = new Map(plays.map((pl, i) => [pl, i + 1]));
  const { sorted, props: sp } = useSort(plays, {
    rank: (pl) => rank.get(pl), player: (pl) => pl.e.player.name, team: (pl) => pl.e.team.abbr, time: (pl) => pl.e.game.start, market: (pl) => pl.e.market.label,
    bet: (pl) => pl.line, edge: (pl) => (showFair ? pl.p : pl.edge), books: (pl) => oddsKey(pl.books[0]?.odds), stake: (pl) => stakeOf(pl).amt,
    placed: (pl) => (isPlaced(placedKey(pl.e.prop.id, pl.side, pl.line)) ? 1 : 0),
  }, ["rank", "player", "team", "time", "market"]);
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[960px] border-separate border-spacing-0 text-[14px]">
        <thead>
          <tr className="text-left">
            <SortTh label="#" {...sp("rank")} className={cx(th, "w-10 text-center")} />
            <SortTh label="Player" {...sp("player")} className={th} align="left" />
            <SortTh label="Team" {...sp("team")} className={cx(th, "text-center")} />
            <SortTh label="Game" {...sp("time")} className={cx(th, "text-center")} title="Sort by game time" />
            <SortTh label="Market" {...sp("market")} className={th} align="left" />
            <SortTh label="Bet" {...sp("bet")} className={cx(th, "text-center")} />
            <th className={cx(th, "text-center")} aria-sort={sp("edge").active ? (sp("edge").dir === 1 ? "ascending" : "descending") : undefined}>
              <span className="inline-flex items-center gap-1.5">
                <button onClick={sp("edge").onSort} className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-fg" title="Sort">{showFair ? "Fair" : "Edge"}<SortArrow active={sp("edge").active} dir={sp("edge").dir} /></button>
                <button onClick={toggleFair} className="rounded px-1 hover:bg-panel-2 hover:text-fg" title="Switch between edge and fair odds">⇄</button>
              </span>
            </th>
            <SortTh label="Books" {...sp("books")} className={th} align="left" title="Sort by the best price" />
            <SortTh label={<span><span className="block">Stake</span><span className="mt-0.5 block normal-case tracking-normal text-muted">{money(total)} total</span></span>} {...sp("stake")} className={cx(th, "text-center")} title={`Suggested stake. Total for this list: ${money(total)}`} />
            <SortTh label="Placed" {...sp("placed")} className={cx(th, "text-right")} align="right" />
          </tr>
        </thead>
        <tbody>
          {(grouped
            ? SECTION_ORDER.map((g) => [g, sorted.filter((pl) => groupOf(pl.e.market.key) === g)] as const).filter(([, rows]) => rows.length)
            : [[null, sorted] as const]
          ).map(([g, rows]) => (
            <Fragment key={g ?? "all"}>
              {g && (
                <tr>
                  <td colSpan={10} className="border-t border-line bg-panel-2/50 px-4 py-2">
                    <span className="text-[13px] font-semibold text-strong">{GROUP_LABEL[g]}</span>
                    <span className="ml-2 text-[12px] text-dim">{rows.length} play{rows.length === 1 ? "" : "s"} · {money(rows.reduce((t, pl) => t + stakeOf(pl).amt, 0))}</span>
                  </td>
                </tr>
              )}
          {rows.map((pl, ri) => {
            const bet = pl.e.market.binary ? (pl.side === "over" ? "Yes" : "No") : `${pl.side === "over" ? "o" : "u"}${fmtLine(pl.line)}`;
            const td = "border-t border-line px-3 py-3 align-middle";
            return (
              <tr key={`${pl.e.prop.id}|${pl.side}|${pl.line}`} className="hover:bg-panel-2/60">
                <td className={cx(td, "text-center text-[12px] tabular-nums text-dim")}>{g ? ri + 1 : rank.get(pl)}</td>
                <td className={td}>
                  <div className="flex items-center gap-3">
                    <Headshot name={pl.e.player.name} color={pl.e.team.color} size={40} src={pl.e.player.headshot} />
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-strong">{pl.e.player.name}</div>
                      <div className="whitespace-nowrap text-[12px] text-dim">
                        {pl.e.player.pos ? `${pl.e.player.pos} · ` : ""}{pl.e.game.homeId === pl.e.team.id ? "vs" : "@"} {pl.e.opp.abbr}
                        {pl.e.projection != null && !pl.e.market.binary && <> · Proj <span className="text-muted">{pl.e.projection.toFixed(1)}</span></>}
                      </div>
                      {pl.e.game.sport === "NFL" && <ModelChips name={pl.e.player.name} team={pl.e.team.abbr} pos={pl.e.player.pos} opp={pl.e.opp.abbr} className="mt-0.5" />}
                    </div>
                  </div>
                </td>
                <td className={cx(td, "text-center")}>
                  <div className="inline-flex flex-col items-center gap-0.5"><TeamLogo team={pl.e.team} size={26} /><span className="text-[11px] text-dim">{pl.e.team.abbr}</span></div>
                </td>
                <td className={cx(td, "whitespace-nowrap text-center text-[12px] text-muted")}><div>{fmtDay(pl.e.game.start)}</div><div>{fmtTime(pl.e.game.start)}</div></td>
                <td className={cx(td, "whitespace-nowrap text-fg")}>{pl.e.market.label}{pl.e.prop.alt || pl.line !== pl.e.line ? <span className="ml-1.5 whitespace-nowrap rounded bg-warn/15 px-1.5 py-0.5 text-[10px] font-semibold text-warn" title={pl.main != null ? `Alt line; the main line is ${pl.main}` : "Alt line"}>ALT{pl.main != null ? ` · main ${pl.main}` : ""}</span> : null}</td>
                <td className={cx(td, "text-center text-[15px] font-bold tabular-nums text-strong")}>{bet}</td>
                <td className={cx(td, "text-center text-[16px] font-bold tabular-nums", showFair ? "text-strong" : edgeCls(pl.edge))} title={showFair ? `${formatPct(pl.edge)} edge` : `Fair ${formatOdds(probToAmerican(pl.p), fmt)}`}>
                  {showFair ? formatOdds(probToAmerican(pl.p), fmt) : formatPct(pl.edge)}
                </td>
                <td className={td}>
                  <div className="flex flex-nowrap gap-1.5">
                    {pl.books.slice(0, 3).map((b, j) => (
                      <span key={b.book} title={`${formatPct(b.edge)} edge`} className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1", j === 0 ? "border-pos/50 bg-pos/10" : "border-line bg-panel-2")}>
                        <BookBadge book={b.book} size="xs" iconOnly />
                        <span className="font-semibold tabular-nums text-fg">{formatOdds(b.odds, fmt)}</span>
                      </span>
                    ))}
                    {pl.books.length > 3 && (
                      <span title={pl.books.slice(3).map((b) => `${b.book} ${formatOdds(b.odds, fmt)}`).join(" · ")} className="inline-flex items-center whitespace-nowrap rounded-md border border-line px-2 py-1 text-[12px] text-muted">+{pl.books.length - 3}</span>
                    )}
                  </div>
                </td>
                <td className={cx(td, "whitespace-nowrap text-center")}>
                  {(() => {
                    const st = stakeOf(pl);
                    return (
                      <div className="inline-flex flex-col items-center leading-tight" title={st.atd ? "From your Anytime TD stake table" : "1 unit"}>
                        <span className="text-[15px] font-bold tabular-nums text-strong">{money(st.amt)}</span>
                        <span className="text-[11px] text-dim">{st.atd ? "ATD table" : "1u"}</span>
                      </div>
                    );
                  })()}
                </td>
                <td className={cx(td, "w-[112px] text-right")}><span className="inline-flex items-center justify-end gap-1"><PickButton o={toOpp(pl)} compact /><PlacedToggle k={placedKey(pl.e.prop.id, pl.side, pl.line)} /></span></td>
              </tr>
            );
          })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

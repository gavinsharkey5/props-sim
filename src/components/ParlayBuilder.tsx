"use client";
import { parlayProb } from "@/lib/sgpCorr";
import { useMemo, useState } from "react";
import { americanToDecimal, decimalToAmerican, formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import { BookBadge, Headshot, TeamLogo, cx } from "./ui";
import { PlacedToggle, usePlaced } from "./edges/common";
import { SortTh, oddsKey, useSort } from "./sortable";
import type { Leg, LegType } from "./ParlayBoard";

/** One bet (player + label) with every book's price for it. */
interface LegGroup { id: string; first: Leg; p: number; byBook: Map<string, Leg>; best: Leg }

const legId = (l: Leg) => `${l.e.player.id}|${l.label}`;
const TYPES: [LegType | "all", string][] = [["all", "All"], ["main", "Main"], ["alt", "Alt"], ["atd", "ATD"]];
const TAG: Record<LegType, [string, string] | null> = { main: null, alt: ["ALT", "bg-warn/15 text-warn"], atd: ["ATD", "bg-sky-500/15 text-sky-300"] };
const PAGE = 40;

/**
 * Build your own parlay: pick legs from the best ones (sorted by chance x edge), and see what the parlay pays
 * at every book that offers all of them, with the chance to hit, fair odds, EV and a suggested stake.
 */
export default function ParlayBuilder({ pool, picks, setPicks, fmt, stakeOf, stars, legHitLabel, mixed }: {
  pool: Leg[]; picks: string[]; setPicks: (ids: string[]) => void; fmt: OddsFormat;
  stakeOf: (odds: number, ev: number, legs?: Leg[]) => number; stars?: Set<string>; legHitLabel: string;
  mixed?: boolean; // legs from main lines, alt lines and Anytime TDs together: show a Type filter and tags
}) {
  const [q, setQ] = useState("");
  const [type, setType] = useState<LegType | "all">("all");
  const [limit, setLimit] = useState(PAGE);

  const groups = useMemo(() => {
    const m = new Map<string, LegGroup>();
    for (const l of pool) {
      const id = legId(l);
      const g = m.get(id);
      if (!g) { m.set(id, { id, first: l, p: l.p, byBook: new Map([[l.book, l]]), best: l }); continue; }
      const cur = g.byBook.get(l.book);
      if (!cur || l.odds > cur.odds) g.byBook.set(l.book, l);
      if (l.odds > g.best.odds) g.best = l;
    }
    return [...m.values()].sort((a, b) => b.p * b.best.edge - a.p * a.best.edge);
  }, [pool]);
  const byId = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const chosen = picks.map((id) => byId.get(id)).filter((g): g is LegGroup => !!g);
  const missing = picks.length - chosen.length; // picked legs no longer on the board (line moved or edge gone)
  const players = new Set(chosen.map((g) => g.first.e.player.id));
  const sameGame = new Set(chosen.map((g) => g.first.e.game.id)).size < chosen.length;
  const pAll = parlayProb(chosen.map((g) => g.first)); // same-game legs allow for how they move together

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return groups.filter((g) => (type === "all" || (g.first.type ?? "main") === type)
      && (!t || `${g.first.e.player.name} ${g.first.e.team.abbr} ${g.first.label} ${g.first.e.market.label}`.toLowerCase().includes(t)));
  }, [groups, q, type]);
  const typeCount = useMemo(() => { const c = { all: groups.length, main: 0, alt: 0, atd: 0 }; for (const g of groups) c[g.first.type ?? "main"]++; return c; }, [groups]);

  // every book offering all the picked legs, best EV first
  const offers = (() => {
    if (chosen.length < 2) return [];
    const books = [...chosen[0].byBook.keys()].filter((b) => chosen.every((g) => g.byBook.has(b)));
    const p = pAll;
    return books.map((book) => {
      const legs = chosen.map((g) => g.byBook.get(book)!);
      const dec = legs.reduce((a, l) => a * americanToDecimal(l.odds), 1);
      return { book, legs, dec, odds: decimalToAmerican(dec), p, ev: p * dec - 1 };
    }).sort((a, b) => b.ev - a.ev);
  })();

  const isPlaced = usePlaced();
  const offerKey = (book: string) => `parlay|${book}|${[...picks].sort().join("+")}`;
  const legSort = useSort(filtered, {
    player: (g) => g.first.e.player.name, bet: (g) => g.first.label, hit: (g) => g.p, price: (g) => oddsKey(g.best.odds), edge: (g) => g.best.edge,
    added: (g) => (picks.includes(g.id) ? 1 : 0),
  }, ["player", "bet"]);
  const offerSort = useSort(offers, {
    book: (o) => o.book, parlay: (o) => o.dec, ev: (o) => o.ev, stake: (o) => stakeOf(o.odds, o.ev, o.legs), placed: (o) => (isPlaced(offerKey(o.book)) ? 1 : 0),
  }, ["book"]);
  const toggle = (id: string) => setPicks(picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id]);
  const usd = (x: number) => `$${x % 1 ? x.toFixed(2) : x}`;

  return (
    <div className="@container min-w-0"><div className="grid gap-4 @[960px]:grid-cols-[minmax(0,1fr)_340px]">
      {/* the legs to pick from */}
      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        {/* type filter + count on the left, search in the middle of the table */}
        <div className="grid grid-cols-1 items-center gap-3 border-b border-line px-4 py-3 @[1020px]:grid-cols-[minmax(max-content,1fr)_minmax(180px,280px)_1fr]">
          <div className="flex min-w-0 items-center gap-3">
            {mixed && (
              <div className="flex h-8 shrink-0 items-center rounded-md border border-line bg-bg/40 p-0.5 text-[12px]" role="tablist" aria-label="Leg type">
                {TYPES.map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={type === k} onClick={() => { setType(k); setLimit(PAGE); }}
                    className={cx("h-full whitespace-nowrap rounded px-2.5 font-semibold", type === k ? "bg-pos/15 text-pos" : "text-muted hover:text-fg")}>
                    {l} <span className="font-normal text-dim">{typeCount[k]}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="whitespace-nowrap text-[14px] font-semibold text-strong" title={legSort.sort.key ? "Click a header again to flip, a third time for the default order. Click a leg to add it." : "Sorted by chance × edge. Click a header to sort, a leg to add it."}>Best Legs <span className="font-normal text-muted">· {filtered.length}</span></div>
          </div>
          <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search player, team or market…"
            className="h-8 w-full rounded-md border border-line bg-bg px-3 text-[13px] text-fg outline-none placeholder:text-dim focus:border-pos/60" />
        </div>
        <div className="overflow-x-auto"><table className="w-full text-[13px]">
          <thead className="whitespace-nowrap text-[11px] uppercase tracking-wider text-dim">
            <tr className="border-b border-line">
              <SortTh label="Player" {...legSort.props("player")} align="left" className="px-4 py-2 text-left font-semibold" />
              <SortTh label="Bet" {...legSort.props("bet")} align="left" className="px-2 py-2 text-left font-semibold" />
              <SortTh label={legHitLabel} {...legSort.props("hit")} className="px-2 py-2 text-center font-semibold" />
              <SortTh label="Best price" {...legSort.props("price")} className="px-2 py-2 text-center font-semibold" />
              <SortTh label="Edge" {...legSort.props("edge")} className="px-2 py-2 text-center font-semibold" />
              <SortTh label="Add" {...legSort.props("added")} align="right" className="w-14 px-2 py-2 text-right font-semibold" title="Sort your picked legs to the top" />
            </tr>
          </thead>
          <tbody>
            {legSort.sorted.slice(0, limit).map((g) => {
              const l = g.first, on = picks.includes(g.id);
              const clash = !on && players.has(l.e.player.id);
              return (
                <tr key={g.id} onClick={() => toggle(g.id)} className={cx("cursor-pointer border-t border-line/50", on ? "bg-pos/10" : "hover:bg-panel-2/60")}>
                  <td className="px-4 py-2">
                    <span className="flex min-w-0 items-center gap-2" title={`${l.e.player.name} · ${l.e.player.pos} · ${l.e.team.abbr} ${l.e.game.homeId === l.e.team.id ? "vs" : "@"} ${l.e.opp.abbr}`}>
                      <Headshot name={l.e.player.name} color={l.e.team.color} size={24} src={l.e.player.headshot} />
                      <TeamLogo team={l.e.team} size={14} />
                      <span className="truncate font-semibold text-fg">{l.e.player.name}</span>
                      {stars?.has(l.e.player.id) && <span className="text-[12px] text-warn" title="On your star list">★</span>}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 font-semibold text-up">{l.label}{mixed && l.type && TAG[l.type] && <span className={cx("ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold", TAG[l.type]![1])}>{TAG[l.type]![0]}</span>}</td>
                  <td className="px-2 py-2 text-center tabular-nums text-muted">{(g.p * 100).toFixed(0)}%</td>
                  <td className="whitespace-nowrap px-2 py-2 text-center">
                    <span className="inline-flex items-center gap-1.5" title={`Best of ${g.byBook.size} book${g.byBook.size === 1 ? "" : "s"}`}><BookBadge book={g.best.book} size="xs" iconOnly /><span className="font-bold tabular-nums text-strong">{formatOdds(g.best.odds, fmt)}</span></span>
                  </td>
                  <td className={cx("px-2 py-2 text-center font-semibold tabular-nums", g.best.edge <= 0 ? "text-neg" : g.best.edge >= 0.5 ? "text-up" : "text-pos")}>{formatPct(g.best.edge)}</td>
                  <td className="px-2 py-2 text-right">
                    <span className={cx("inline-flex h-7 w-8 items-center justify-center rounded-md border text-[12px] font-semibold",
                      on ? "border-pos bg-pos text-on-accent" : clash ? "border-line text-dim" : "border-pos/50 text-pos")}
                      title={on ? "Remove from your parlay" : clash ? "This player already has a leg in your parlay" : "Add to your parlay"}>{on ? "✓" : "+"}</span>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">No legs match.</td></tr>}
          </tbody>
        </table></div>
        {filtered.length > limit && (
          <div className="border-t border-line px-4 py-3 text-center">
            <button onClick={() => setLimit((n) => n + PAGE)} className="rounded-lg border border-line px-4 py-1.5 text-[13px] font-semibold text-muted hover:text-fg">
              Show {Math.min(PAGE, filtered.length - limit)} more <span className="font-normal">· {filtered.length - limit} left</span>
            </button>
          </div>
        )}
      </div>

      {/* your parlay */}
      <div className="self-start rounded-xl border border-line bg-panel @[960px]:sticky @[960px]:top-4">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <div className="text-[14px] font-semibold text-strong">Your Parlay <span className="font-normal text-muted">· {chosen.length} leg{chosen.length === 1 ? "" : "s"}</span></div>
          {picks.length > 0 && <button onClick={() => setPicks([])} className="ml-auto text-[12px] text-muted hover:text-fg">Clear</button>}
        </div>
        {chosen.length === 0 ? (
          <div className="px-4 py-8 text-center text-[13px] text-muted">Add 2 or more legs from the list to price your parlay at every book.</div>
        ) : (
          <div className="flex flex-col gap-1.5 px-4 py-3">
            {chosen.map((g) => (
              <div key={g.id} className="flex items-center gap-2 text-[13px]">
                <Headshot name={g.first.e.player.name} color={g.first.e.team.color} size={22} src={g.first.e.player.headshot} />
                <span className="min-w-0 flex-1 truncate"><span className="font-semibold text-fg">{g.first.e.player.name}</span> <span className="font-semibold text-up">{g.first.label}</span></span>
                <span className="tabular-nums text-muted">{(g.p * 100).toFixed(0)}%</span>
                <button onClick={() => toggle(g.id)} className="px-1 text-dim hover:text-neg" title="Remove">×</button>
              </div>
            ))}
            {missing > 0 && <div className="text-[11px] text-warn">{missing} picked leg{missing === 1 ? " is" : "s are"} no longer on the board (line moved or edge gone).</div>}
            {sameGame && <div className="text-[11px] text-warn">Same game: the book will reprice these legs, so the payout may be lower.</div>}
            {chosen.length !== players.size && <div className="text-[11px] text-warn">Two legs on one player are linked, so the chance to hit below is off.</div>}
          </div>
        )}
        {chosen.length >= 2 && (
          <div className="border-t border-line">
            <div className="flex items-baseline gap-3 px-4 pt-3 text-[12px] text-muted">
              <span>Hit <b className="text-[15px] tabular-nums text-strong">{(pAll * 100).toFixed(pAll < 0.1 ? 1 : 0)}%</b></span>
              <span>Fair <b className="tabular-nums text-fg">{formatOdds(Math.round(probToAmerican(pAll)), fmt)}</b></span>
            </div>
            {offers.length === 0 ? (
              <div className="px-4 py-4 text-[13px] text-muted">No single book offers all of these legs. A parlay has to be placed at one book.</div>
            ) : (
              <table className="mt-2 w-full text-[13px]">
                <thead className="whitespace-nowrap text-[11px] uppercase tracking-wider text-dim">
                  <tr className="border-y border-line">
                    <SortTh label="Book" {...offerSort.props("book")} align="left" className="px-2 py-2 text-left font-semibold" />
                    <SortTh label="Parlay" {...offerSort.props("parlay")} className="px-2 py-2 text-center font-semibold" />
                    <SortTh label="EV" {...offerSort.props("ev")} className="px-2 py-2 text-center font-semibold" />
                    <SortTh label="Stake" {...offerSort.props("stake")} className="px-2 py-2 text-center font-semibold" />
                    <SortTh label="✓" {...offerSort.props("placed")} className="px-2 py-2 text-center font-semibold" title="Mark as placed" />
                  </tr>
                </thead>
                <tbody>
                  {offerSort.sorted.map((o) => {
                    const st = stakeOf(o.odds, o.ev, o.legs);
                    return (
                      <tr key={o.book} className={cx("border-t border-line/50", o === offers[0] && "bg-pos/5")}>
                        <td className="px-2 py-2" title={o.legs.map((l) => `${l.e.player.name} ${l.label} ${formatOdds(l.odds, fmt)}`).join("\n")}><span className="inline-flex items-center gap-1.5"><BookBadge book={o.book} size="sm" iconOnly /></span></td>
                        <td className="px-2 py-2 text-center font-bold tabular-nums text-strong">{formatOdds(Math.round(o.odds), fmt)}</td>
                        <td className={cx("px-2 py-2 text-center font-bold tabular-nums", o.ev <= 0 ? "text-neg" : o.ev >= 0.5 ? "text-up" : "text-pos")}>{formatPct(o.ev)}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-center">
                          <div className="font-semibold tabular-nums text-fg">{usd(st)}</div>
                          <div className="text-[11px] tabular-nums text-dim">to win {usd(Math.round(st * (o.dec - 1)))}</div>
                        </td>
                        <td className="px-2 py-2 text-center"><span className="inline-flex"><PlacedToggle k={offerKey(o.book)} /></span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div></div>
  );
}

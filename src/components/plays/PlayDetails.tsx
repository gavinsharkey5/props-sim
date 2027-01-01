"use client";
import Link from "next/link";
import { useState } from "react";
import type { Play } from "@/lib/plays";
import { PHONE_NAMES, marketValue } from "@/lib/markets";
import { formatOdds, formatPct, probToAmerican, type OddsFormat } from "@/lib/odds";
import { useData } from "@/store/data";
import InjuryTag from "../InjuryTag";
import { LowMinutesNote } from "../LowMinutes";
import Unverified from "../Unverified";
import { PlayerPhoto, PosMatchup } from "./common";
import { POLY } from "@/lib/polymarket";
import BookMoney from "../BookMoney";
import { moneyOn } from "@/lib/bookPrice";
import FeeNote from "../FeeNote";
import { BookBadge, TeamMark, cx, fmtLine } from "../ui";
import { IUser } from "../icons";

/** Names too long for a phone row, on top of the ones Parlays shortens. */
const TIGHT: Record<string, string> = { ...PHONE_NAMES, q1pts: "1Q Pts", q1reb: "1Q Reb", q1ast: "1Q Ast" };

/** "Over 31.5 Completions" ("o31.5 Completions" when short, "o31.5 Pass Comp" when tight), "Anytime TD", "No Anytime TD". */
export function betText(pl: Play, short: boolean | "tight" = false): string {
  const m = pl.e.market;
  if (m.binary) return pl.side === "over" ? m.label : `No ${m.label}`;
  const side = pl.side === "over" ? (short ? "o" : "Over ") : short ? "u" : "Under ";
  const name = short === "tight" ? TIGHT[m.key] ?? m.label : m.label;
  return `${side}${fmtLine(pl.line)} ${name}`;
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** Last 10 games against this play's own line and side (an alt line differs from the prop's main line). Green games win the bet, red lose it (so an under is green below the line), gray lands on the line. */
function Last10({ pl }: { pl: Play }) {
  const logs = useData((s) => s.slates[pl.e.player.sport]?.logs[pl.e.player.id]);
  const vals = (logs ?? []).slice(-10).map((g) => marketValue(pl.e.market, g.stats));
  if (!vals.length) return <p className="mt-4 text-[13px] text-dim">No recent games to show.</p>;
  const line = pl.e.market.binary ? 0.5 : pl.line;
  const hit = (v: number) => (pl.side === "over" ? v > line : v < line);
  const n = vals.filter(hit).length;
  const max = Math.max(line, ...vals) * 1.05;
  return (
    <div className="mt-5">
      <div className="relative flex h-24 items-end gap-1.5" role="img" aria-label={`Hit in ${n} of the last ${vals.length} games: ${vals.join(", ")}`}>
        {vals.map((v, i) => (
          <span key={i} title={String(v)} className={cx("flex-1 rounded-t-[3px]", v === line ? "bg-line-2" : hit(v) ? "bg-pos" : "bg-neg")} style={{ height: `${Math.max(3, (v / max) * 100)}%` }} />
        ))}
        <span className="absolute inset-x-0 border-t border-dashed border-muted" style={{ bottom: `${(line / max) * 100}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-muted">Hit <b className="text-strong">{n} of Last {vals.length}</b></p>
    </div>
  );
}

const PRICES = 5;

/** One play up close: recent games, our numbers, and every book's price at this line. */
export default function PlayDetails({ pl, fmt, action, lines, link, firstTab = "bet", short }: { pl: Play; fmt: OddsFormat; action: React.ReactNode; lines?: React.ReactNode /* adds an "All lines" tab */; link?: React.ReactNode; firstTab?: "bet" | "lines"; short?: boolean /* "o31.5" title */ }) {
  const [tab, setTab] = useState<"bet" | "lines">(firstTab);
  const [all, setAll] = useState(false);
  const { e, side, line } = pl;
  const prices = e.books
    .filter((b) => b.line === line)
    .map((b) => ({ book: b.book, odds: side === "over" ? b.over : b.under, edge: side === "over" ? b.edgeOver : b.edgeUnder, money: moneyOn(b, side) }))
    .filter((b): b is { book: string; odds: number; edge: number | undefined; money: number | null } => b.odds != null)
    .sort((a, b) => b.odds - a.odds);
  const href = `/player/${e.player.id}?market=${e.market.key}&line=${line}`;
  const rows: [string, React.ReactNode, React.ReactNode?][] = [
    ...(e.fair == null && pl.edge === 0 ? [] : [["Edge", <span key="e" className={pl.edge > 0 ? "text-pos" : "text-muted"}>{formatPct(pl.edge)}</span>],
    ["Fair Odds", formatOdds(probToAmerican(pl.p), fmt)]] as [string, React.ReactNode][]), // no projections: neither is known
    ...(e.projection != null && !e.market.binary ? [["Projection", e.projection.toFixed(2)] as [string, React.ReactNode]] : []),
    ...(e.dvpRank != null ? [["dvp", `${ordinal(e.dvpRank)} toughest`, <span key="d" className="inline-flex items-center gap-1.5"><TeamMark team={e.opp} size={16} />vs {e.player.pos}</span>] as [string, React.ReactNode, React.ReactNode]] : []),
  ];
  return (
    <section aria-label={`${e.player.name} details`}>
      <div className="flex items-center gap-4">
        <PlayerPhoto e={e} size={64} />
        <div className="min-w-0 flex-1">
          <Link href={href} className="block truncate text-[18px] font-bold tracking-tight text-strong hover:underline">{e.player.name}</Link>
          <div className="flex items-center gap-1.5 text-[13px] text-muted">
            <PosMatchup e={e} />
          </div>
          <InjuryTag player={e.player} full className="mt-1 block whitespace-normal!" />
        </div>
      </div>
      <LowMinutesNote e={e} />
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="text-[16px] font-semibold text-strong"><span title={short ? betText(pl) : undefined}>{betText(pl, short)}</span><Unverified e={e} line={line} className="block text-[12px]" /></div>
        {action}
      </div>
      {lines && (
        <div role="tablist" aria-label="Details" className="mt-4 grid grid-cols-2 rounded-lg bg-panel-2 p-0.5 text-[13px]">
          {([["bet", "This Bet"], ["lines", "All Lines"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("h-8 rounded-md font-semibold", tab === k ? "bg-bg text-strong" : "text-muted hover:text-fg")}>{l}</button>
          ))}
        </div>
      )}
      {lines && tab === "lines" ? <div className="mt-4">{lines}</div> : (<>
      <Last10 pl={pl} />
      <dl className="mt-4 space-y-2 text-[13.5px]">
        {rows.map(([k, v, label]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{label ?? k}</dt><dd className="font-semibold tabular-nums text-strong">{v}</dd></div>)}
      </dl>
      <div className="mb-2 mt-5 flex items-baseline gap-3 text-[11.5px] text-dim"><h3 className="flex-1 whitespace-nowrap text-[13px] font-semibold text-strong">Prices at This Line</h3>{prices.some((b) => b.money != null || b.book === POLY) && <span title="Dollars available to bet at that price">Liquidity</span>}<span className="w-11 text-right">Odds</span><span className="w-[68px] text-right">{prices.some((b) => b.edge != null) && "Edge"}</span></div>
      <ul className="space-y-1.5 text-[13.5px]">
        {(all ? prices : prices.slice(0, PRICES)).map((b) => (
          <li key={b.book} className="flex items-center gap-3">
            <BookBadge book={b.book} size="sm" className="flex-1 text-[13px]! text-muted" />
            <BookMoney e={e} book={b.book} line={line} side={side} odds={b.odds} money={b.money} className="text-[12px]!" />
            <b className="w-11 text-right tabular-nums text-strong">{formatOdds(b.odds, fmt)}</b>
            <span className={cx("w-[68px] text-right tabular-nums", (b.edge ?? 0) > 0 ? "text-pos" : "text-dim")}>{b.edge != null ? formatPct(b.edge) : ""}</span>
          </li>
        ))}
      </ul>
      <FeeNote books={(all ? prices : prices.slice(0, PRICES)).map((b) => b.book)} className="mt-2" />
      </>)}
      <div className="mt-3 flex justify-between gap-3 text-[13px] font-medium text-muted">
        <Link href={href} className="flex items-center gap-1.5 hover:text-fg hover:underline"><IUser className="h-3.5 w-3.5" />Full Player Page</Link>
        {link}
        {tab === "bet" && prices.length > PRICES && <button onClick={() => setAll(!all)} className="hover:text-fg hover:underline">{all ? "Fewer Books" : `${prices.length - PRICES} More Books`}</button>}
      </div>
    </section>
  );
}

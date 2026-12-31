"use client";
import Link from "next/link";
import { useApp, type Settings, type SlipPick } from "@/store/app";
import type { EdgeOpp } from "@/lib/edges";
import { formatOdds, formatPct } from "@/lib/odds";
import { BookBadge, Headshot, Liquidity, TeamLogo, TeamMark, cx, edgeBg } from "../ui";
import type { EvalProp } from "@/lib/evaluate";
import { atdStake, isAtdYes } from "@/lib/atd";
import { capStake, limitFor } from "@/lib/betLimits";
import { ICopy, ITrash } from "../icons";
import { moneyOn } from "@/lib/bookPrice";
import { useData } from "@/store/data";
import { PlayerPic } from "../plays/common";

export function stakeFor(o: EdgeOpp, s: Settings): number {
  const sport = o.e.player.sport;
  const amt = s.stakeMode !== "flat" ? Math.max(1, Math.round(o.kelly * s.bankroll)) : isAtdYes(o.e.market.key, o.side) ? atdStake(o.odds, o.edge) : s.flatStakes?.[sport] ?? 20;
  return capStake(amt, s.betLimits, sport, o.book).amt;
}

export function toPick(o: EdgeOpp, s: Settings): SlipPick {
  return {
    playerId: o.e.player.id, propId: o.e.prop.id, market: o.e.market.key, side: o.side, line: o.line,
    book: o.book, odds: o.odds, edge: o.edge, stake: stakeFor(o, s), ...(o.est ? { est: true } : {}),
    sport: o.e.player.sport, gameId: o.e.game.id, label: `${o.e.player.name} ${o.label}`,
    link: (() => { const b = o.e.books.find((x) => x.book === o.book && x.line === o.line); return o.side === "over" ? b?.overLink : b?.underLink; })(),
  };
}

const BOOK_HOME: Record<string, string> = {
  polymarket: "https://polymarket.com/sports", kalshi: "https://kalshi.com/sports", draftkings: "https://sportsbook.draftkings.com",
  fanduel: "https://sportsbook.fanduel.com", caesars: "https://sportsbook.caesars.com", betmgm: "https://sports.betmgm.com",
  betrivers: "https://www.betrivers.com", thescore: "https://sportsbook.thescore.bet", hardrock: "https://app.hardrock.bet",
  fanatics: "https://sportsbook.fanatics.com", bet365: "https://www.bet365.com", novig: "https://novig.us", prophetx: "https://www.prophetx.co",
};
/** Where "Bet" goes: the book's exact-bet link (with your state and stake filled in), or the book's site when it sends none. */
export function betHref(p: { link?: string; book: string; stake: number }, state?: string): { href: string; exact: boolean; needsState?: boolean } | null {
  if (p.link) {
    if (p.link.includes("{state}") && !state) return { href: "/settings#books", exact: false, needsState: true };
    const href = p.link
      .replaceAll("{state}", (state ?? "").toLowerCase())
      .replaceAll("{pickType}", "single")
      .replaceAll("{wagerAmount}", String(p.stake || ""));
    return { href, exact: true };
  }
  const home = BOOK_HOME[p.book];
  return home ? { href: home, exact: false } : null;
}

export function isPicked(slip: Record<string, SlipPick>, o: EdgeOpp) {
  const p = slip[o.e.player.id];
  return !!p && p.propId === o.e.prop.id && p.side === o.side && p.line === o.line && p.book === o.book;
}

export function PlayerHead({ e, size = 36 }: { e: EvalProp; size?: number }) {
  return (
    <Link href={`/player/${e.player.id}`} className="flex min-w-0 items-center gap-2.5">
      <div className="relative shrink-0">
        <Headshot name={e.player.name} color={e.team.color} size={size} src={e.player.headshot} />
        <span className="absolute -bottom-1 -right-1"><TeamLogo team={e.team} size={14} /></span>
      </div>
      <div className="min-w-0">
        <div className="truncate font-semibold hover:text-pos">{e.player.name} <span className="text-xs font-normal text-dim">{e.player.pos}</span></div>
        <div className="truncate text-[11px] text-muted">{e.game.homeId === e.team.id ? "vs" : "@"} <TeamMark team={e.opp} size={14} /></div>
      </div>
    </Link>
  );
}

export function EdgePill({ edge }: { edge: number }) {
  return (
    <span className="inline-flex min-w-16 justify-center rounded-md px-2 py-1 text-sm font-bold tabular-nums text-fg" style={{ background: edgeBg(edge) }}>
      {formatPct(edge)}
    </span>
  );
}

export function PickButton({ o, compact }: { o: EdgeOpp; compact?: boolean }) {
  const { slip, pick, unpick, settings } = useApp();
  const on = isPicked(slip, o);
  const other = !!slip[o.e.player.id] && !on;
  return (
    <button
      onClick={() => (on ? unpick(o.e.player.id) : pick(toPick(o, settings)))}
      className={cx(
        "shrink-0 whitespace-nowrap rounded-md border text-xs font-semibold transition",
        compact ? "inline-flex h-7 w-[62px] items-center justify-center" : "px-3 py-1.5",
        on ? "border-pos bg-pos text-on-accent" : other ? "border-line text-dim hover:border-line-2 hover:text-muted" : "border-pos/50 text-pos hover:bg-pos/10",
      )}
      title={other ? "Replaces this player's current pick (1 bet per player)" : undefined}
    >
      {on ? "✓ Picked" : other ? "Swap" : "Pick"}
    </button>
  );
}

export function OppPrice({ o }: { o: EdgeOpp }) {
  const fmt = useApp((s) => s.settings.oddsFormat);
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-xs">
      <b className="tabular-nums text-fg">{formatOdds(o.odds, fmt)}</b>
      <BookBadge book={o.book} size="xs" className="text-muted" />
    </span>
  );
}

export function Slip() {
  const { slip, unpick, set, settings, sport } = useApp();
  const slates = useData((s) => s.slates);
  /** Headshot for a pick, once its sport's players are loaded. */
  const photo = (p: SlipPick) => {
    const slate = slates[p.sport], pl = slate?.players[p.playerId];
    return pl && <PlayerPic name={pl.name} team={slate.teams[pl.teamId]} src={pl.headshot} size={32} left />;
  };
  const odds = useData((s) => s.odds);
  /** Money there right now at a pick's price, not when it was picked. Unknown once the price has moved. */
  const available = (p: SlipPick) => {
    const b = odds[p.sport]?.props.find((x) => x.id === p.propId)?.books.find((x) => x.book === p.book && x.line === p.line && x[p.side] === p.odds);
    return b && moneyOn(b, p.side);
  };
  const fmt = settings.oddsFormat;
  const picks = Object.values(slip).sort((a, b) => a.book.localeCompare(b.book) || b.edge - a.edge);
  const books = Array.from(new Set(picks.map((p) => p.book)));
  const total = picks.reduce((a, p) => a + p.stake, 0);
  const byGame = new Map<string, number>();
  for (const p of picks) byGame.set(p.gameId, (byGame.get(p.gameId) ?? 0) + p.stake);
  const ev = picks.reduce((a, p) => a + (p.est ? 0 : p.stake * p.edge), 0);
  const copy = () =>
    navigator.clipboard?.writeText(picks.map((p) => `${p.label} ${formatOdds(p.odds)} @ ${p.book} — $${p.stake}${p.est ? "" : ` (${formatPct(p.edge)})`}`).join("\n"));
  return (
    <aside className="rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="whitespace-nowrap font-semibold" title="One bet per player">Bet Slip <span className="text-xs font-normal text-muted">{picks.length}</span></h2>
        <span className="text-xs text-muted">{settings.stakeMode === "flat" ? `Flat $${settings.flatStakes?.[sport] ?? 20} ${sport}${sport !== "NBA" ? " · ATD by table" : ""}` : `$${settings.bankroll.toLocaleString()} · ${settings.kellyFraction}× Kelly`}</span>
      </div>
      {!picks.length ? (
        <p className="px-4 py-6 text-center text-sm text-muted">Pick one market per player. Picking another market for the same player swaps it.</p>
      ) : (
        <div>
          {books.map((bk) => (
            <div key={bk}>
              <div className="flex items-center justify-between bg-panel-2/60 px-4 py-1.5 text-[11px] text-muted">
                <BookBadge book={bk} size="xs" className="font-semibold text-fg" />
                <span>{picks.filter((p) => p.book === bk).length} bet{picks.filter((p) => p.book === bk).length > 1 ? "s" : ""} · ${picks.filter((p) => p.book === bk).reduce((a, p) => a + p.stake, 0)}</span>
              </div>
          {picks.filter((p) => p.book === bk).map((p) => (
            <div key={p.playerId} className={cx("px-4 py-2.5", p.sport !== sport && "opacity-60")}>
              <div className="flex items-center gap-3.5 pl-0.5 text-sm font-medium">{photo(p)}<span className="min-w-0">{p.label}{(() => { const m = available(p); return <Liquidity money={m} word className={cx("block leading-tight", m != null && m < p.stake && "font-semibold! text-warn!")} />; })()}</span></div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <b className="text-fg">{formatOdds(p.odds, fmt)}</b> {!p.est && <span className="text-pos">{formatPct(p.edge)}</span>}
                    {p.sport !== sport && <span className="rounded bg-line px-1 text-[10px]">{p.sport}</span>}
                    {(() => { const top = limitFor(settings.betLimits, p.sport, p.book); return top != null && <span title="Your bet limit at this book, from Settings" className={cx("whitespace-nowrap", p.stake > top && "font-semibold text-warn")}>Max ${top}</span>; })()}
                  </div>
                </div>
                <label className="flex items-center gap-0.5 text-sm">
                  $
                  <input
                    type="number"
                    value={p.stake}
                    onChange={(ev) => set({ slip: { ...slip, [p.playerId]: { ...p, stake: Math.max(0, +ev.target.value || 0) } } })}
                    className="h-7 w-16 rounded-md border border-line bg-panel-2 px-1.5 text-right"
                  />
                </label>
                <BetLink p={p} />
                <PlacedToggle k={placedKey(p.propId, p.side, p.line)} />
                <button onClick={() => unpick(p.playerId)} className="px-1 text-dim hover:text-neg" aria-label="Remove">✕</button>
              </div>
            </div>
          ))}
            </div>
          ))}
        </div>
      )}
      {picks.length > 0 && (
        <div className="space-y-1 border-t border-line px-4 py-3 text-xs">
          <div className="flex justify-between"><span className="text-muted">Total Stake</span><b>${total.toLocaleString()} <span className="font-normal text-muted">({((total / Math.max(1, settings.bankroll)) * 100).toFixed(1)}% of bankroll)</span></b></div>
          {picks.some((p) => !p.est) && <div className="flex justify-between"><span className="text-muted">Expected Profit</span><b className="text-pos">+${ev.toFixed(2)}</b></div>}
          <div className="flex justify-between"><span className="text-muted">Games</span><span>{byGame.size} · max ${Math.max(...byGame.values())} in one game</span></div>
          <div className="flex gap-2 pt-2">
            <button onClick={copy} className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-pos text-xs font-semibold text-on-accent"><ICopy className="h-3.5 w-3.5" />Copy Slip</button>
            <button onClick={() => { if (confirm(`Clear all ${picks.length} ${picks.length === 1 ? "pick" : "picks"} from your bet slip?`)) set({ slip: {} }); }} aria-label="Clear slip" title="Clear slip" className="flex h-8 w-8 items-center justify-center rounded-md border border-line text-muted hover:text-neg"><ITrash /></button>
          </div>
        </div>
      )}
    </aside>
  );
}

export function BetLink({ p, parlay }: { p: { link?: string; book: string; stake: number }; parlay?: boolean }) {
  const state = useApp((s) => s.settings.betState);
  const b = betHref(p, state);
  if (!b) return null;
  if (b.needsState)
    return <Link href={b.href} className={cx("inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-warn/60 text-xs font-semibold text-warn", parlay ? "h-9 w-[60px]" : "h-7 w-[76px]")} title="This book's bet links need your state. Set it in Settings.">Set State</Link>;
  return (
    <a href={b.href} target="_blank" rel="noopener noreferrer"
      className={cx(parlay ? "h-9 w-[60px]" : "h-7 w-[76px]", "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md text-xs font-semibold", b.exact ? "bg-pos text-on-accent" : "border border-line text-muted hover:text-fg")}
      title={parlay ? (b.exact ? "Opens the book with these legs in its bet slip. Check the legs and the price before you place it" : "This book can't be filled in from a link; opens the book's site") : b.exact ? "Opens this exact bet in the book's bet slip" : "This book doesn't send bet links; opens the book's site"}>
      {b.exact ? "Bet ↗" : "Open ↗"}
    </a>
  );
}

export const placedKey = (propId: string, side: string, line: number) => `${propId}|${side}|${line}`;
const DAY = 36 * 3600e3;
export function usePlaced() {
  const placed = useApp((s) => s.placed);
  return (k: string) => { const t = placed?.[k]; return !!t && Date.now() - t < DAY; };
}
/** Mark a bet as placed at the book (or un-mark it). */
export function PlacedToggle({ k, label }: { k: string; label?: boolean }) {
  const on = usePlaced()(k);
  const toggle = useApp((s) => s.togglePlaced);
  return (
    <button
      onClick={(ev) => { ev.stopPropagation(); toggle(k); }}
      title={on ? "Marked as placed. Click to un-mark" : "Mark this bet as placed"}
      className={cx("inline-flex h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border text-xs font-semibold transition",
        label ? "px-2" : "w-7",
        on ? "border-up bg-up/20 text-up" : "border-line text-dim hover:border-up/60 hover:text-up")}
    >
      {on ? "✓" : "○"}{label && (on ? " Placed" : " Placed?")}
    </button>
  );
}

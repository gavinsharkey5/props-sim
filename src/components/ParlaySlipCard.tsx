"use client";
import Link from "next/link";
import { useApp } from "@/store/app";
import { currentParlay, useParlaySlip, type ParlaySlip } from "@/store/parlaySlip";
import { formatOdds } from "@/lib/odds";
import { BookBadge, fmtTime } from "./ui";
import { BetLink } from "./edges/common";
import { PlayerPic, money } from "./plays/common";
import { IX } from "./icons";

export function useParlay() {
  const picks = useApp((s) => s.grid.pvBuildPicks);
  return currentParlay(useParlaySlip((s) => s.parlay), picks ?? []);
}

/** Your books that can't take the whole parlay, with the legs each one doesn't have. */
export function MissingBooks({ partial, legs }: { partial: ParlaySlip["partial"]; legs: ParlaySlip["legs"] }) {
  if (!partial?.length) return null;
  return (
    <div className="border-t border-line px-4 pb-2 pt-3" role="group" aria-label="Books missing a leg">
      <div className="pb-1 text-[12px] font-semibold text-muted">Books Missing a Leg</div>
      <ul>
        {partial.map((b) => (
          <li key={b.book} className="flex items-start gap-3 py-1.5">
            <BookBadge book={b.book} size="sm" className="w-[104px] shrink-0 text-fg" />
            <span className="min-w-0 flex-1 text-right text-[12.5px] leading-snug text-muted">
              {b.missing.length === legs.length ? "Has none of these legs" : legs.filter((l) => b.missing.includes(l.id)).map((l) => <span key={l.id} className="block">No {l.name} {l.text}</span>)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Your built parlay inside the Slip: its legs, then every book that takes them, with a button that opens it there. */
export default function ParlaySlipCard({ onLeave }: { onLeave: () => void }) {
  const p = useParlay();
  const picks = useApp((s) => s.grid.pvBuildPicks) ?? [];
  const setGrid = useApp((s) => s.setGrid);
  const fmt = useApp((s) => s.settings.oddsFormat);
  if (!p) return null;
  return (
    <section aria-label="Your parlay" className="gold-chest rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="font-semibold text-strong">Your Parlay <span className="text-xs font-normal text-muted">{p.legs.length} Leg{p.legs.length === 1 ? "" : "s"}</span></h2>
        <button type="button" onClick={() => setGrid({ pvBuildPicks: [] })} className="-my-2 -mr-2 px-2 py-2 text-[13px] text-muted hover:text-fg">Clear</button>
      </div>
      <ul className="px-4 py-2">
        {p.legs.map((l) => (
          <li key={l.id} className="flex items-center gap-3.5 py-1.5">
            <PlayerPic name={l.name} team={l.team} src={l.photo} size={32} left />
            <span className="min-w-0 flex-1 leading-snug"><b className="block truncate text-[14px] font-semibold text-strong">{l.name}</b><span className="block truncate text-[13px] text-muted">{l.text}</span></span>
            <button type="button" onClick={() => setGrid({ pvBuildPicks: picks.filter((x) => x !== l.id) })} aria-label={`Remove ${l.name}`} className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center text-muted hover:text-neg"><IX className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      {p.offers.length > 0 ? (
        <>
          <ul className="border-t border-line">
            {p.offers.map((o) => (
              <li key={o.book} className="flex items-center gap-3 border-b border-line/60 px-4 py-2">
                <BookBadge book={o.book} size="md" className="min-w-0 flex-1 text-fg" />
                <span className="text-right leading-tight"><b className="block text-[15px] tabular-nums text-strong">{formatOdds(Math.round(o.odds), fmt)}</b><span className="text-[11.5px] tabular-nums text-muted">{money(o.stake)} wins {money(Math.round(o.stake * (o.dec - 1)))}</span></span>
                <BetLink parlay p={{ book: o.book, stake: o.stake, link: o.link }} />
              </li>
            ))}
          </ul>
          <p className="px-4 py-2.5 text-[12px] leading-snug text-muted">{p.pricedAt && `Prices as of ${fmtTime(p.pricedAt)}. `}<b className="font-semibold text-fg">Bet</b> fills in the legs at that book. <b className="font-semibold text-fg">Open</b> only opens the book. Check the legs and price before you place it.</p>
        </>
      ) : p.partial?.length ? (
        <p className="border-t border-line px-4 py-3 text-[13px] text-muted">None of your books has all of these legs.</p>
      ) : (
        <p className="border-t border-line px-4 py-3 text-[13px] text-muted">
          {p.legs.length < 2 ? "Add another leg to see prices." : <><Link href="/parlays" onClick={onLeave} className="font-semibold text-fg underline underline-offset-2">Open Parlays</Link> to see which books take these legs together.</>}
        </p>
      )}
      <MissingBooks partial={p.partial} legs={p.legs} />
    </section>
  );
}

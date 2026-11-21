"use client";
import { Fragment, useState } from "react";
import { useApp } from "@/store/app";
import { sameLean, type EdgeOpp, type PlayerEdges } from "@/lib/edges";
import { formatOdds } from "@/lib/odds";
import { BOOK_BY_KEY } from "@/lib/types";
import { BookBadge, cx, fmtLine, hitColor } from "../ui";
import MiniChart from "../MiniChart";
import { EdgePill, FloatingSlip, PickButton, PlayerHead, Slip, isPicked } from "./common";

/** One line per player: their best bet and best book. Expand to compare the player's other edges. */
export default function LayoutList({ players }: { players: PlayerEdges[] }) {
  const slip = useApp((s) => s.slip);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="grid gap-4 2xl:grid-cols-[1fr_320px]">
      <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-panel">
        <div className="hidden grid-cols-[22px_minmax(165px,1.3fr)_minmax(150px,1.2fr)_104px_72px_minmax(130px,1fr)_68px_64px] items-center gap-2 border-b border-line px-3 py-2 text-[11px] uppercase tracking-wide text-muted md:grid">
          <span>#</span><span>Player</span><span>Best bet</span><span>L10</span><span className="text-right">Proj</span><span>Best price</span><span className="text-center">Edge</span><span />
        </div>
        {players.map((pl, i) => {
          const picked = slip[pl.playerId];
          const expanded = open.has(pl.playerId);
          const more = pl.opps.length - 1;
          const lean = sameLean(pl);
          return (
            <Fragment key={pl.playerId}>
              <Row o={pl.best} rank={i + 1} head dim={!!picked && !isPicked(slip, pl.best)}>
                {more > 0 && (
                  <button onClick={() => toggle(pl.playerId)} className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted hover:text-fg">
                    <span>{expanded ? "▾" : "▸"} {more} more edge{more > 1 ? "s" : ""}</span>
                    {lean && <span className="rounded bg-warn/15 px-1 text-warn" title="The player's other edges lean the same way on shared stats — they win or lose together with this bet.">same lean</span>}
                  </button>
                )}
              </Row>
              {expanded && pl.opps.slice(1).map((o) => <Row key={o.key} o={o} sub dim={!!picked && !isPicked(slip, o)} />)}
            </Fragment>
          );
        })}
      </div>
      <div className="hidden 2xl:sticky 2xl:top-16 2xl:block 2xl:self-start"><Slip /></div>
      <FloatingSlip />
    </div>
  );
}

function Row({ o, rank, head, sub, dim, children }: { o: EdgeOpp; rank?: number; head?: boolean; sub?: boolean; dim?: boolean; children?: React.ReactNode }) {
  const fmt = useApp((s) => s.settings.oddsFormat);
  const slip = useApp((s) => s.slip);
  const on = isPicked(slip, o);
  const e = o.e;
  const proj = e.projection;
  const projGood = proj != null && !e.market.binary ? (o.side === "over" ? proj > o.line : proj < o.line) : true;
  const l10 = e.last10.map((x) => ({ v: x.v, hit: o.side === "over" ? x.v > o.line : x.v < o.line }));
  const hits = l10.filter((x) => x.hit).length;
  const bk = e.books.find((b) => b.book === o.book && b.line === o.line);
  const fair = o.side === "over" ? bk?.fairOver : bk?.fairUnder;
  const gap = proj != null && !e.market.binary ? proj - o.line : null;
  return (
    <div
      className={cx(
        "grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 border-b border-line/60 px-3 py-2 last:border-0 md:grid-cols-[22px_minmax(165px,1.3fr)_minmax(150px,1.2fr)_104px_72px_minmax(130px,1fr)_68px_64px]",
        sub && "bg-bg/40",
        on && "bg-pos/5",
        dim && "opacity-45",
      )}
    >
      <span className="hidden text-xs text-dim md:block">{rank ?? ""}</span>
      <div className="min-w-0">
        {head ? <PlayerHead e={e} size={32} /> : <span className="pl-10 text-[11px] text-dim">alternative</span>}
        {children}
      </div>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <div className="flex items-center gap-1.5 truncate text-sm font-semibold">
          <span className={o.side === "over" ? "text-pos" : "text-neg"}>{e.market.binary ? (o.side === "over" ? "Yes" : "No") : `${o.side === "over" ? "O" : "U"} ${fmtLine(o.line)}`}</span>
          <span className="truncate">{e.market.label}</span>
          {e.prop.alt && <span className="rounded bg-line px-1 text-[10px] font-normal text-muted">ALT</span>}
        </div>
        {o.altCount > 0 && <div className="text-[11px] text-dim">+{o.altCount} other line{o.altCount > 1 ? "s" : ""} also qualify</div>}
      </div>
      <div className="hidden items-center gap-1.5 md:flex" title="Last 10 games vs this line (green = this bet would have won)">
        {l10.length ? <MiniChart values={l10} line={o.line} width={64} height={22} /> : null}
        <span className={cx("text-[11px] tabular-nums", hitColor(l10.length ? hits / l10.length : null))}>{l10.length ? `${hits}/${l10.length}` : "—"}</span>
      </div>
      <div className={cx("hidden text-right text-sm tabular-nums md:block", projGood ? "text-fg" : "text-neg")}>
        {proj == null ? "—" : e.market.binary ? `${(proj * 100).toFixed(0)}%` : proj.toFixed(2)}
        <div className="text-[10px] text-dim">
          {gap != null ? <span className={projGood ? "text-pos/80" : "text-neg/80"}>{gap > 0 ? "+" : ""}{gap.toFixed(1)}</span> : null}
          {e.projMinutes ? <span> · {Math.round(e.projMinutes)}m</span> : null}
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-sm">
          <b className="tabular-nums">{formatOdds(o.odds, fmt)}</b>
          <BookBadge book={o.book} size="xs" className="text-muted" />
        </div>
        <div className="truncate text-[10px] text-dim">
          {fair != null && <>fair {formatOdds(fair, fmt)} · </>}
          {o.next ? `next ${formatOdds(o.next.odds, fmt)} ${BOOK_BY_KEY[o.next.book]?.name ?? o.next.book}` : "only book"}
        </div>
      </div>
      <div className="flex items-center gap-2 md:contents">
        <span className="md:flex md:justify-center"><EdgePill edge={o.edge} /></span>
        <span className="md:flex md:justify-end"><PickButton o={o} compact /></span>
      </div>
    </div>
  );
}

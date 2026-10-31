"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import type { EvalProp } from "@/lib/evaluate";
import { BOOK_BY_KEY } from "@/lib/types";
import MiniChart from "./MiniChart";
import { DvpCell, Edge, GradeBadge, Headshot, HitCell, Odds, TeamLogo, cx, fmtLine, fmtTime } from "./ui";
import { IArrowDown, IArrowUp, IStar } from "./icons";

type SortKey = "player" | "odds" | "season" | "h2h" | "l10" | "dvp" | "grade" | "proj" | "fair" | "edge";

const PAGE = 60;

export default function PropTable({ rows, dvpTeams }: { rows: EvalProp[]; dvpTeams: number }) {
  const { watchlist, toggleWatch, settings } = useApp();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "edge", dir: -1 });
  const [limit, setLimit] = useState(PAGE);
  const fmt = settings.oddsFormat;

  const sorted = useMemo(() => {
    const val = (e: EvalProp): number | string | null => {
      switch (sort.key) {
        case "player": return e.player.name;
        case "odds": return (e.side === "over" ? e.best.over?.odds : e.best.under?.odds) ?? null;
        case "season": return e.hit.season.rate;
        case "h2h": return e.hit.h2h.rate;
        case "l10": return e.hit.l10.rate;
        case "dvp": return e.dvpFavor;
        case "grade": return e.gradeScore;
        case "proj": return e.projection != null ? e.projection - e.line : null;
        case "fair": return e.fair ? (e.side === "over" ? e.fair.pOver : e.fair.pUnder) : null;
        case "edge": return e.sideEdge?.edge ?? null;
      }
    };
    const arr = [...rows];
    arr.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va == null && vb == null) return sort.key === "edge" ? b.gradeScore - a.gradeScore : 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "string") return va.localeCompare(vb as string) * sort.dir;
      return ((va as number) - (vb as number)) * sort.dir;
    });
    return arr;
  }, [rows, sort]);

  const H = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={cx("whitespace-nowrap px-2 py-2.5 text-[11px] font-medium uppercase tracking-wide text-muted", className)}>
      <button onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : k === "player" ? 1 : -1 }))} className="inline-flex items-center gap-1 hover:text-fg">
        {children}
        {sort.key === k && (sort.dir === 1 ? <IArrowUp className="h-3 w-3" /> : <IArrowDown className="h-3 w-3" />)}
      </button>
    </th>
  );

  if (!rows.length) return <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">No props match these filters.</div>;

  return (
    <div className="rounded-xl border border-line bg-panel">
      {/* desktop / tablet table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-line">
            <tr className="text-left">
              <th className="w-8" />
              <H k="player" className="text-left">Player</H>
              <th className="px-2 py-2.5 text-[11px] font-medium uppercase tracking-wide text-muted">L10</th>
              <H k="odds" className="text-center">Odds</H>
              <H k="season" className="text-center">Season</H>
              <H k="h2h" className="text-center">H2H</H>
              <H k="dvp" className="text-center">DVP</H>
              <H k="grade" className="text-center">Matchup</H>
              <H k="proj" className="text-center">Proj</H>
              <H k="fair" className="text-center">Fair</H>
              <H k="edge" className="text-center">Edge</H>
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, limit).map((e) => {
              const odds = e.side === "over" ? e.best.over : e.best.under;
              const fair = e.fair ? (e.side === "over" ? e.fair.over : e.fair.under) : null;
              const href = `/player/${e.player.id}?market=${e.market.key}&line=${e.line}`;
              return (
                <tr key={e.prop.id + e.side} className="border-b border-line/60 last:border-0 hover:bg-panel-2/60">
                  <td className="pl-3">
                    <button onClick={() => toggleWatch(e.watchKey)} aria-label="Watch">
                      <IStar className={cx("h-4 w-4", watchlist.includes(e.watchKey) ? "text-yellow-400" : "text-dim hover:text-muted")} filled={watchlist.includes(e.watchKey)} />
                    </button>
                  </td>
                  <td className="px-2 py-2">
                    <Link href={href} className="flex items-center gap-3">
                      <div className="relative">
                        <Headshot name={e.player.name} color={e.team.color} src={e.player.headshot} />
                        <span className="absolute -bottom-1 -right-1"><TeamLogo team={e.team} size={15} /></span>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{e.player.name} <span className="text-xs font-normal text-dim">{e.player.pos}</span></div>
                        <div className="truncate text-xs text-muted">
                          <span className={e.side === "over" ? "text-pos" : "text-neg"}>{e.market.binary ? (e.side === "over" ? "Yes" : "No") : `${e.side === "over" ? "O" : "U"} ${fmtLine(e.line)}`}</span>{" "}
                          {e.market.label}{e.prop.alt && <span className="ml-1 rounded bg-line px-1 text-[10px]">ALT</span>}
                          <span className="text-dim"> · {e.game.homeId === e.team.id ? "vs" : "@"} {e.opp.abbr} {fmtTime(e.game.start)}</span>
                        </div>
                      </div>
                    </Link>
                  </td>
                  <td className="px-2"><MiniChart values={e.last10} line={e.line} /></td>
                  <td className="px-2 text-center">
                    {odds ? (
                      <div className="flex flex-col items-center">
                        <span className="font-semibold"><Odds v={odds.odds} fmt={fmt} /></span>
                        <span className="text-[10px] text-dim">{BOOK_BY_KEY[odds.book]?.short}</span>
                      </div>
                    ) : <span className="text-dim">—</span>}
                  </td>
                  <td className="px-2 text-center"><HitCell h={e.hit.season} /></td>
                  <td className="px-2 text-center"><HitCell h={e.hit.h2h} /></td>
                  <td className="px-2 text-center"><DvpCell rank={e.dvpRank} favor={e.dvpFavor} total={dvpTeams} /></td>
                  <td className="px-2 text-center"><GradeBadge g={e.grade} /></td>
                  <td className="px-2 text-center tabular-nums">
                    {e.projection != null ? (
                      <span className={cx("font-semibold", e.market.binary ? "" : (e.side === "over" ? e.projection > e.line : e.projection < e.line) ? "text-pos" : "text-neg")}>
                        {e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(1)}
                      </span>
                    ) : <span className="text-dim">—</span>}
                  </td>
                  <td className="px-2 text-center"><Odds v={fair} fmt={fmt} /></td>
                  <td className="px-2 pr-3 text-center">
                    {e.sideEdge ? (
                      <div className="flex flex-col items-center">
                        <Edge e={e.sideEdge.edge} />
                        <span className="text-[10px] text-dim">{BOOK_BY_KEY[e.sideEdge.book]?.short} <Odds v={e.sideEdge.odds} fmt={fmt} /></span>
                      </div>
                    ) : <span className="text-dim">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* mobile cards */}
      <div className="divide-y divide-line md:hidden">
        {sorted.slice(0, limit).map((e) => {
          const odds = e.side === "over" ? e.best.over : e.best.under;
          return (
            <Link key={e.prop.id + e.side} href={`/player/${e.player.id}?market=${e.market.key}&line=${e.line}`} className="block p-3">
              <div className="flex items-center gap-3">
                <Headshot name={e.player.name} color={e.team.color} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{e.player.name} <span className="text-xs font-normal text-dim">{e.team.abbr} {e.player.pos}</span></div>
                  <div className="truncate text-xs text-muted">
                    <span className={e.side === "over" ? "text-pos" : "text-neg"}>{e.market.binary ? (e.side === "over" ? "Yes" : "No") : `${e.side === "over" ? "O" : "U"} ${fmtLine(e.line)}`}</span> {e.market.label} · {e.opp.abbr}
                  </div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-semibold">{odds ? <Odds v={odds.odds} fmt={fmt} /> : "—"}</div>
                  {e.sideEdge && <div className="text-xs"><Edge e={e.sideEdge.edge} /></div>}
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <MiniChart values={e.last10} line={e.line} />
                <div className="flex items-center gap-1.5 text-[10px] text-muted">
                  <span>SZN</span><HitCell h={e.hit.season} />
                  <DvpCell rank={e.dvpRank} favor={e.dvpFavor} total={dvpTeams} />
                  <GradeBadge g={e.grade} />
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {sorted.length > limit && (
        <button onClick={() => setLimit((l) => l + PAGE)} className="w-full border-t border-line py-3 text-sm text-muted hover:bg-panel-2 hover:text-fg">
          Show more ({sorted.length - limit} remaining)
        </button>
      )}
    </div>
  );
}

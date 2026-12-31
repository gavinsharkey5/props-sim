"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/store/app";
import { useAccess } from "@/store/access";
import type { EvalProp, Hit } from "@/lib/evaluate";
import { formatPct } from "@/lib/odds";
import { hitLabel, rankRate, recentHit } from "@/lib/recent";
import MiniChart from "./MiniChart";
import { PlayerPhoto, PosMatchup } from "./plays/common";
import Unverified from "./Unverified";
import { BookBadge, CHIP, Liquidity, Odds, cx, favorTint, fmtLine, gradeTint } from "./ui";
import { IArrowDown, IArrowUp, IStar } from "./icons";

export type SortKey = "player" | "odds" | "season" | "h2h" | "l10" | "dvp" | "grade" | "proj" | "fair" | "edge";

const PAGE = 60;
export const SORTS: [SortKey, string][] = [["edge", "Best Edge"], ["l10", "Last 10"], ["season", "Season"], ["h2h", "Vs Opponent"], ["dvp", "Defense"], ["grade", "Matchup"], ["odds", "Longest Odds"], ["player", "Player"]];

export interface PropSort { key: SortKey; dir: 1 | -1 }
export const sortFor = (key: SortKey): PropSort => ({ key, dir: key === "player" ? 1 : -1 });

/**
 * `sort` and `onSort`: the page holds the sort and shows its own menu on phones.
 * `status` sits beside the sort menu on tablets; on phones, and at 980px and up, the page shows it in its own toolbar.
 */
export default function PropTable({ rows, dvpTeams, sort: outer, onSort, status }: { rows: EvalProp[]; dvpTeams: number; sort?: PropSort; onSort?: (s: PropSort) => void; status?: React.ReactNode }) {
  const { watchlist, toggleWatch, settings, setSettings } = useApp();
  // owner only: just the lines. No side, colors, grade, fair odds or edge; games are counted for the over in every row, and both prices show
  const owner = useAccess((s) => s.owner), plain = owner && !!settings.hidePicks;
  const [own, setOwn] = useState<PropSort>(sortFor("edge"));
  const picked = outer ?? own, setSort = onSort ?? setOwn;
  // no projections: no Proj, Fair or Edge columns, and the list starts with the lines that hit most often lately
  const priced = useMemo(() => rows.some((e) => e.fair || e.projection != null), [rows]);
  const sort = useMemo(() => ((!priced && ["edge", "proj", "fair"].includes(picked.key)) || (plain && ["edge", "fair", "grade"].includes(picked.key)) ? { key: "l10" as SortKey, dir: -1 as const } : picked), [priced, plain, picked]);
  const sorts = SORTS.filter(([k]) => (priced && !plain) || k !== "edge").filter(([k]) => !plain || k !== "grade");
  const [limit, setLimit] = useState(PAGE);
  const fmt = settings.oddsFormat;

  const sorted = useMemo(() => {
    const hits = (e: EvalProp) => (plain ? e.overHit : e.hit);
    const val = (e: EvalProp): number | string | null => {
      switch (sort.key) {
        case "player": return e.player.name;
        case "odds": return (plain || e.side === "over" ? e.best.over?.odds : e.best.under?.odds) ?? null;
        case "season": return hits(e).season.rate;
        case "h2h": return hits(e).h2h.rate;
        case "l10": return priced ? hits(e).l10.rate : rankRate(recentHit(e, e.line, plain ? "over" : e.side));
        case "dvp": return plain ? e.dvpRank : e.dvpFavor;
        case "grade": return e.gradeScore;
        case "proj": return e.projection != null ? e.projection - e.line : null;
        case "fair": return e.fair ? (e.side === "over" ? e.fair.pOver : e.fair.pUnder) : null;
        case "edge": return e.sideEdge?.edge ?? null;
      }
    };
    const oddsOf = (e: EvalProp) => (plain || e.side === "over" ? e.best.over?.odds : e.best.under?.odds) ?? -1e6;
    const arr = [...rows];
    arr.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va == null && vb == null) return sort.key === "edge" && !plain ? b.gradeScore - a.gradeScore : 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "string") return va.localeCompare(vb as string) * sort.dir;
      return ((va as number) - (vb as number)) * sort.dir || (priced ? 0 : oddsOf(b) - oddsOf(a)); // same hit rate: the better price first
    });
    return arr;
  }, [rows, sort, priced, plain]);

  // every centered column gets the same share, so the headings are evenly spaced; Player takes what is left
  const even = { width: plain ? (priced ? "9.5%" : "10.5%") : priced ? "7.25%" : "9.5%" };
  const H = ({ k, children, title }: { k: SortKey; children: React.ReactNode; title?: string }) => (
    <th style={k === "player" ? undefined : even} aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className={cx("whitespace-nowrap px-2 pb-2.5 font-medium", k === "player" ? "text-left" : "text-center")}>
      <button title={title} onClick={() => setSort({ key: k, dir: sort.key === k ? (-sort.dir as 1 | -1) : k === "player" ? 1 : -1 })} className="relative hover:text-fg">
        {children}
        {/* outside the label, so the heading stays centered over its column */}
        {sort.key === k && <span className="absolute left-full top-1/2 ml-1 -translate-y-1/2">{sort.dir === 1 ? <IArrowUp className="h-3 w-3" /> : <IArrowDown className="h-3 w-3" />}</span>}
      </button>
    </th>
  );
  const star = (e: EvalProp) => {
    const on = watchlist.includes(e.watchKey);
    return (
      <button onClick={() => toggleWatch(e.watchKey)} aria-pressed={on} aria-label={`Watch ${e.player.name}, ${e.market.label}`} className="p-1">
        <IStar className={cx("h-4 w-4", on ? "text-warn" : "text-dim hover:text-muted")} filled={on} />
      </button>
    );
  };
  const href = (e: EvalProp) => `/player/${e.player.id}?market=${e.market.key}&line=${e.line}`;
  const best = (e: EvalProp) => (e.side === "over" ? e.best.over : e.best.under);
  const bet = (e: EvalProp) => (plain ? (e.market.binary ? e.market.label : `${fmtLine(e.line)} ${e.market.label}`) : e.market.binary ? `${e.market.label}${e.side === "over" ? "" : ": No"}` : `${e.side === "over" ? "Over" : "Under"} ${fmtLine(e.line)} ${e.market.label}`);
  const hits = (e: EvalProp) => (plain ? e.overHit : e.hit);
  const shade = (rate: number | null) => (plain ? (rate == null ? "text-dim" : "text-fg") : tone(rate));
  const defTint = (e: EvalProp) => (plain ? "bg-panel-2 text-fg" : favorTint(e.dvpFavor));
  const price = (o?: { book: string; odds: number; money?: number }) => (o ? <span className={cx("mx-auto grid w-fit items-center gap-x-2 text-left", plain && priced ? "grid-cols-[48px_14px_36px]" : "grid-cols-[48px_78px_36px]")}><b className="text-right text-[15px] text-strong"><Odds v={o.odds} fmt={fmt} /></b><BookBadge book={o.book} size="sm" className="text-muted" iconOnly={plain && priced} /><Liquidity money={o.money} className="text-right" /></span> : <span className="text-dim">—</span>);
  const counted = plain ? ". Counts games over the line" : "";
  const matchup = (e: EvalProp) => <PosMatchup e={e} size={16} />;
  const proj = (e: EvalProp) => (e.projection == null ? "—" : e.market.binary ? `${(e.projection * 100).toFixed(0)}%` : e.projection.toFixed(2));
  const defense = (e: EvalProp) => `Defense ranks ${e.dvpRank} of ${dvpTeams} against the position (1 = toughest, ${dvpTeams} = softest)`;

  if (!rows.length) return <div className="rounded-xl bg-panel p-10 text-center text-muted">No props match these filters.</div>;

  return (
    <div className="@container">
      {owner && (
        <label title="Shows each line with both prices and no suggested side" className="mb-2 flex h-8 w-fit cursor-pointer items-center gap-2 whitespace-nowrap text-[13px] font-semibold text-muted hover:text-fg">
          <input type="checkbox" checked={plain} onChange={(ev) => setSettings({ hidePicks: ev.target.checked })} className="h-4 w-4 accent-[var(--color-fg)]" />
          Hide o/u
        </label>
      )}
      {/* wide: one row per prop */}
      <div className="hidden overflow-x-auto @[980px]:block">
        <table className="w-full text-[14px] tabular-nums">
          <thead>
            <tr className="text-[12.5px] text-dim">
              <th className="w-8" />
              <H k="player">Player</H>
              {!plain && <th style={even} className="px-2 pb-2.5 text-center font-medium">Side</th>}
              <th style={even} className="px-2 pb-2.5 text-center font-medium">Line</th>
              <H k="l10" title={plain ? `Last 10 games${counted}` : "Last 10 games. Green bars beat the line"}>{plain ? "Last 10 Over" : "Last 10"}</H>
              <H k="season" title={plain ? `This season${counted}` : undefined}>{plain ? "Season Over" : "Season"}</H>
              <H k="h2h" title={`Games against this opponent, this season and last${counted}. The player page has the full career.`}>{plain ? "Vs Opp Over" : "Vs Opp"}</H>
              <H k="dvp" title={`Defense against the position: 1 = toughest, ${dvpTeams} = softest${plain ? "" : ". Green is good for this bet, red is bad"}`}>Defense</H>
              {!plain && <H k="grade" title="Defense, recent form and history combined, A to F">Matchup</H>}
              {priced && <H k="proj">Proj</H>}
              {priced && !plain && <><H k="fair">Fair</H>
              <H k="edge">Edge</H></>}
              {plain ? <><H k="odds" title="Best price on the over">Over</H>
              <th style={even} title="Best price on the under" className="px-2 pb-2.5 text-center font-medium">Under</th></> : <H k="odds">Best Price</H>}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, limit).map((e) => {
              const odds = best(e);
              return (
                <tr key={e.prop.id + e.side} className="border-t border-line hover:bg-panel/60">
                  <td>{star(e)}</td>
                  <td className="px-2 py-2.5">
                    <Link href={href(e)} className="group flex items-center gap-3.5">
                      <PlayerPhoto e={e} size={32} />
                      <span className="min-w-0">
                        <span className="block max-w-44 truncate font-semibold text-strong group-hover:underline">{e.player.name}</span>
                        <span className="block whitespace-nowrap text-[12px] text-dim">{matchup(e)}</span>
                      </span>
                    </Link>
                  </td>
                  {!plain && <td className="whitespace-nowrap px-2 text-center font-semibold text-fg">{e.market.binary ? (e.side === "over" ? "Yes" : "No") : e.side === "over" ? "Over" : "Under"}</td>}
                  <td className="whitespace-nowrap px-2 text-center">
                    {e.market.binary ? <span className="font-medium text-fg">{e.market.label}</span> : <>
                      <span className="block font-semibold text-fg">{fmtLine(e.line)}{e.prop.alt && <span className="ml-1.5 text-[12px] font-normal text-dim">alt</span>}</span>
                      <span className="block text-[12.5px] text-muted">{e.market.label}</span>
                      <Unverified e={e} className="block text-[12px]" />
                    </>}
                  </td>
                  <td className="px-2"><span className="flex items-center justify-center gap-2.5"><MiniChart values={e.last10} line={e.line} width={70} height={26} plain={plain} /><span className={cx("text-[12.5px]", shade(hits(e).l10.rate))}>{hitLabel(hits(e).l10)}</span></span></td>
                  <td className="px-2 text-center"><Rate h={hits(e).season} shade={shade} /></td>
                  <td className="px-2 text-center"><Rate h={hits(e).h2h} shade={shade} /></td>
                  <td className="px-2 text-center">{e.dvpRank == null ? <span className="text-dim">—</span> : <span title={defense(e)} className={cx(CHIP, defTint(e))}>{e.dvpRank}</span>}</td>
                  {!plain && <td className="px-2 text-center"><span className={cx(CHIP, gradeTint(e.grade))}>{e.grade}</span></td>}
                  {priced && <td className="px-2 text-center font-semibold text-fg">{proj(e)}</td>}
                  {priced && !plain && <><td className="px-2 text-center text-muted"><Odds v={e.fair ? (e.side === "over" ? e.fair.over : e.fair.under) : null} fmt={fmt} /></td>
                  <td className={cx("px-2 text-center text-[15px] font-bold", (e.sideEdge?.edge ?? 0) > 0 ? "text-pos" : "text-dim")}>{e.sideEdge ? formatPct(e.sideEdge.edge) : "—"}</td></>}
                  {plain ? <><td className="whitespace-nowrap px-2 text-center">{price(e.best.over)}</td>
                  <td className="whitespace-nowrap px-2 text-center">{price(e.best.under)}</td></> : <td className="whitespace-nowrap px-2 text-center">{price(odds)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* narrow: stacked, with a sort menu in place of the headings */}
      <div className="@[980px]:hidden">
        <div className={cx("mb-3 flex items-center justify-between gap-3", outer && "max-sm:hidden")}>
        <label className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted">
          Sort
          <select value={sort.key} onChange={(ev) => setSort(sortFor(ev.target.value as SortKey))} className="bg-transparent font-semibold text-fg outline-none">
            {sorts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {status}
        </div>
        <ul className="tabular-nums">
          {sorted.slice(0, limit).map((e) => {
            const odds = best(e);
            return (
              <li key={e.prop.id + e.side} className="flex gap-1 border-t border-line py-3">
                <Link href={href(e)} className="min-w-0 flex-1">
                  <span className="flex items-center gap-3.5">
                    <PlayerPhoto e={e} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-strong">{e.player.name}</span>
                      <span className="block text-[14px] font-medium leading-snug text-fg">{bet(e)}{e.prop.alt && <span className="ml-1.5 text-[12px] font-normal text-dim">alt</span>}</span>
                      <Unverified e={e} className="block text-[12px]" />
                      <span className="block text-[12px] text-dim">{matchup(e)}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      {priced && !plain && <span className={cx("block text-[16px] font-bold", (e.sideEdge?.edge ?? 0) > 0 ? "text-pos" : "text-dim")}>{e.sideEdge ? formatPct(e.sideEdge.edge) : "—"}</span>}
                      {(plain ? [["O", e.best.over], ["U", e.best.under]] as const : [["", odds]] as const).map(([l, o]) => o && <span key={l} className="flex items-center justify-end gap-1.5 text-[14px] font-semibold leading-6 text-strong">{l && <span className="font-medium text-dim">{e.market.binary ? (l === "O" ? "Yes" : "No") : l}</span>}<Odds v={o.odds} fmt={fmt} /><BookBadge book={o.book} size="sm" iconOnly /><Liquidity money={o.money} /></span>)}
                    </span>
                  </span>
                  <span className="mt-2.5 flex items-end justify-between gap-3 text-[12px]">
                    <MiniChart values={e.last10} line={e.line} width={84} height={26} plain={plain} />
                    <Stat label={plain ? "L10 Over" : "Last 10"} cls={shade(hits(e).l10.rate)}>{hitLabel(hits(e).l10)}</Stat>
                    <Stat label={plain ? "Season Over" : "Season"} cls={shade(hits(e).season.rate)}>{hits(e).season.rate == null ? "—" : `${Math.round(hits(e).season.rate! * 100)}%`}</Stat>
                    <Stat label="Defense" cls={e.dvpRank == null ? "text-dim" : cx(CHIP, defTint(e))}>{e.dvpRank ?? "—"}</Stat>
                    {!plain && <Stat label="Matchup" cls={cx(CHIP, gradeTint(e.grade))}>{e.grade}</Stat>}
                  </span>
                </Link>
                <span className="-mr-1 self-start">{star(e)}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {sorted.length > limit && (
        <button onClick={() => setLimit((l) => l + PAGE)} className="mt-2 h-10 w-full rounded-lg bg-panel text-[13px] font-semibold text-muted hover:bg-panel-2 hover:text-fg">
          Show {Math.min(PAGE, sorted.length - limit)} more · {(sorted.length - limit).toLocaleString("en-US")} left
        </button>
      )}
    </div>
  );
}

/** Green when it usually hits; everything else stays neutral. */
const tone = (rate: number | null | undefined) => (rate == null ? "text-dim" : rate >= 0.6 ? "font-semibold text-pos" : rate < 0.4 ? "text-muted" : "text-fg");

/** Defense rank adjusted for the side: a soft defense is good for an over and bad for an under. */

function Rate({ h, shade }: { h: Hit; shade: (rate: number | null) => string }) {
  if (h.rate == null) return <span className="text-dim">—</span>;
  return <span className="whitespace-nowrap"><span className={shade(h.rate)}>{Math.round(h.rate * 100)}%</span> <span className="text-[12px] text-dim">{h.hits}/{h.n}</span></span>;
}

function Stat({ label, cls, children }: { label: string; cls: string; children: React.ReactNode }) {
  return <span className="text-right"><span className="block text-[11px] text-dim">{label}</span><span className={cx("text-[13px]", cls)}>{children}</span></span>;
}

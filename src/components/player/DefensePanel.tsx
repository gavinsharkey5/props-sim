"use client";
import { useEffect, useState } from "react";
import { defenseStats, type MarketDef } from "@/lib/markets";
import { dvpRankFor, type Side } from "@/lib/evaluate";
import { POS_GROUP_LABEL, posGroup, posGroupsFor, type PosGroup } from "@/lib/positions";
import { espnGameHref } from "@/lib/espnGame";
import { shortName } from "@/lib/names";
import type { Slate, Sport, Team } from "@/lib/types";
import { formatOdds, type OddsFormat } from "@/lib/odds";
import { CHIP, TeamLogo, TeamMark, cx, favorTint, fmtLine } from "../ui";
import { SortTh, oddsKey, sortControl, sortRows, type SortState } from "../sortable";

interface Row { date: string; athleteId: string; name: string; teamId: string; min?: number; stats: Record<string, number>; avg: Record<string, number>; lines?: Record<string, { line: number; odds: number | null }> }

const NBA_STRIP: [string, string][] = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["fg3m", "3PM"]];
const CATCHER_STRIP: [string, string][] = [["rec_yds", "Rec Yds"], ["rec", "Rec"], ["rec_long", "Longest"], ["td", "TD"]];
/** The four ranks across the top, by position tab. */
const STRIP: Record<PosGroup, [string, string][]> = {
  G: NBA_STRIP, F: NBA_STRIP, C: NBA_STRIP,
  QB: [["pass_yds", "Pass Yds"], ["pass_td", "Pass TD"], ["pass_cmp", "Cmp"], ["rush_yds", "Rush Yds"]],
  RB: [["rush_yds", "Rush Yds"], ["rush_att", "Rush Att"], ["rec_yds", "Rec Yds"], ["td", "TD"]],
  WR: CATCHER_STRIP, TE: CATCHER_STRIP,
};
const PAGE = 20; // games the summary counts
const FIRST = 8; // rows listed before "Show more"

/** NFL: did the player have a chance in this market? (a carry for rushing, a target for receiving, a pass for passing) */
function hadChance(stats: string[], s: Record<string, number>) {
  return stats.some((k) =>
    k === "td" ? s.rush_att > 0 || s.tgt > 0
      : k.startsWith("pass") ? s.pass_att > 0
        : k.startsWith("rush") ? s.rush_att > 0
          : s.tgt > 0);
}

/** Rank color for this bet: a soft defense (high rank) is good for overs, a tough one (low rank) for unders. Same colors as Props. */
function rankCls(rank: number | undefined | null, n: number, side: Side) {
  if (rank == null) return "text-dim";
  const soft = (rank - 1) / Math.max(1, n - 1);
  return favorTint(side === "over" ? soft : 1 - soft);
}
/** Longest full name that fits on a computer. Longer ones, and all names on phones, get a first initial. */
const LONG_NAME = 20;
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][(n % 100 >= 11 && n % 100 <= 13) || n % 10 > 3 ? 0 : n % 10]}`;

export default function DefensePanel({ sport, slate, opp, pos, market, line, side, fmt }: { sport: Sport; slate: Omit<Slate, "props">; opp: Team; pos: string; market: MarketDef; line: number; side: Side; fmt: OddsFormat }) {
  const groups = posGroupsFor(sport);
  const own = pos ? posGroup(sport, pos) ?? groups[0] : undefined; // unknown position: let the user pick a tab
  const [group, setGroup] = useState<PosGroup | undefined>(own);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(false);
  const [srt, setSrt] = useState<SortState>({ key: null, dir: -1 });
  const sp = sortControl(srt, setSrt, ["player"]);
  useEffect(() => setGroup(own), [own]);
  useEffect(() => { setLimit(PAGE); setOpen(false); }, [opp.id, group, market.key]);
  useEffect(() => {
    if (!group) return;
    let live = true;
    setRows(null); setErr(false);
    fetch(`/api/defense/${sport}?team=${encodeURIComponent(opp.id)}&group=${group}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => live && setRows(d.rows ?? []))
      .catch(() => live && setErr(true));
    return () => { live = false; };
  }, [sport, opp.id, group]);

  if (!groups.length) {
    return (
      <section className="rounded-xl bg-panel p-5 text-[14px] text-muted">
        No {sport} defense ranks yet.
      </section>
    );
  }

  const nfl = sport === "NFL";
  const head = (
    <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
      <h2 className="flex items-center gap-2 text-[16px] font-semibold text-strong"><TeamMark team={opp} size={24} />Defense</h2>
      <div role="group" aria-label="Position" className="flex rounded-lg bg-bg p-1 text-[13px]">
        {groups.map((g) => (
          <button key={g} title={POS_GROUP_LABEL[g]} aria-pressed={group === g} onClick={() => setGroup(g)} className={cx("h-7 rounded-md px-2.5 font-semibold", group === g ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>{g}</button>
        ))}
      </div>
    </div>
  );
  if (!group) {
    return (
      <section className="overflow-hidden rounded-xl bg-panel">
        {head}
        <p className="p-5 text-[13.5px] text-muted">Position unknown. Pick one above.</p>
      </section>
    );
  }
  const n = slate.dvpTeams;
  const ranks = slate.dvp[opp.id]?.[group];
  const allowed = slate.allowed[opp.id]?.[group];
  const stats = defenseStats(market);
  const td = stats[0] === "td";
  const known = nfl
    ? ["pass_yds", "pass_td", "pass_att", "pass_cmp", "pass_int", "rush_yds", "rush_att", "rush_long", "rec", "rec_yds", "rec_long", "td"]
    : ["pts", "reb", "ast", "fg3m", "stl", "blk", "tov", "fga", "fg3a", "ftm"];
  const usable = (td || !market.binary) && stats.length > 0 && stats.every((k) => known.includes(k));
  const val = (r: Record<string, number>) => stats.reduce((a, k) => a + (r[k] ?? 0), 0);
  const mRank = usable ? dvpRankFor(slate, opp.id, group, market) : null;
  const pool = (rows ?? []).filter((r) => !nfl || hadChance(stats, r.stats));
  const shown = pool.slice(0, limit);
  const bar = td ? (market.key === "two_td" ? 1.5 : 0.5) : line; // yes/no touchdown bets: did he score enough
  const beat = shown.filter((r) => val(r.stats) > val(r.avg)).length;
  const overLine = shown.filter((r) => val(r.stats) > bar).length;
  const diff = shown.length ? shown.reduce((a, r) => a + val(r.stats) - val(r.avg), 0) / shown.length : 0;
  // the line each player faced (NFL). Touchdown bets have odds but no number to show
  const faced = (r: Row) => r.lines?.[market.key];
  const showOdds = nfl && market.key !== "first_td" && market.key !== "two_td";
  const showLine = showOdds && !td;
  const lined = shown.filter((r) => showLine && faced(r));
  const beatLine = lined.filter((r) => val(r.stats) > faced(r)!.line).length;
  /** first initial and last name, or more letters when a teammate or someone else listed here would look the same */
  const listed = pool.map((r) => r.name);
  const brief = (r: Row) => shortName(r.name, [...listed, ...Object.values(slate.players).filter((p) => p.teamId === r.teamId).map((p) => p.name)]);
  /** what a result is judged against: the line he faced, else his average */
  const target = (r: Row) => (td ? bar : showLine ? faced(r)?.line : undefined) ?? val(r.avg);
  const short = stats.length === 1 ? STRIP[group].find(([k]) => k === stats[0])?.[1] ?? market.label : market.label;

  return (
    <section className="overflow-hidden rounded-xl bg-panel">
      {head}

      {/* rank strip */}
      <div className="mt-4 grid grid-cols-4 gap-1 px-4 text-center">
        {STRIP[group].map(([k, label]) => (
          <div key={k} className={cx("rounded-lg px-1 py-2.5", stats.includes(k) && "bg-panel-2")}>
            <div className="mb-1 text-[12.5px] text-muted">{label}</div>
            <span className={cx(CHIP, "text-[14px] tabular-nums", rankCls(ranks?.[k], n, side))}>{ranks?.[k] ? ord(ranks[k]) : "—"}</span>
            <div title="Allowed per game" className="mt-1 text-[11.5px] tabular-nums text-dim">{allowed?.[k] != null ? `${allowed[k].toFixed(1)}/GM` : ""}</div>
          </div>
        ))}
      </div>
      {mRank != null && (
        <div className="px-5 pt-4">
          <div className="mb-2 flex justify-between text-[13px]">
            <span className="text-muted">{short} vs {group}</span>
            <span className="font-semibold text-strong">{ord(mRank)} of {n}</span>
          </div>
          <div className={cx("relative h-1.5 rounded-full", side === "over" ? "bg-gradient-to-r" : "bg-gradient-to-l", "from-neg via-warn to-pos")}>
            <span className="absolute top-1/2 h-4 w-1.5 -translate-y-1/2 rounded bg-strong ring-2 ring-panel" style={{ left: `calc(${((mRank - 1) / Math.max(1, n - 1)) * 100}% - 3px)` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[12px] text-dim"><span>Tough</span><span>Soft</span></div>
        </div>
      )}

      {/* recent games */}
      <div className="mt-5 border-t border-line px-5 pb-2 pt-4">
        <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-strong">Recent {group}s vs <TeamMark team={opp} size={18} /></h3>
        <div className="mt-1 text-[13px] leading-relaxed text-muted">
          {usable && shown.length > 0 && (
            <><b className="text-fg">{beat}/{shown.length}</b> Beat Avg{!td && <> (<span className={diff >= 0 ? "text-up" : "text-down"}>{diff >= 0 ? "+" : ""}{diff.toFixed(1)}</span>)</>} · <b className="text-fg">{overLine}/{shown.length}</b> {td ? (market.key === "two_td" ? "Scored 2+" : "Scored") : `Over ${fmtLine(line)}`}{lined.length > 0 && <> · <b className="text-fg">{beatLine}/{lined.length}</b> Beat Line</>}</>
          )}
        </div>
      </div>
      {!usable ? (
        <div className="px-5 pb-5 text-[13.5px] text-dim">Not available for {market.label}.</div>
      ) : err ? (
        <div className="px-5 pb-5 text-[13.5px] text-dim">Couldn&apos;t load box scores.</div>
      ) : rows == null ? (
        <div className="px-5 pb-5 text-[13.5px] text-dim">Loading box scores…</div>
      ) : (
        <div className="pb-2">
          <table className={cx("w-full text-[13px] sm:text-[12.5px]", nfl && "table-fixed [&_th_button]:gap-0.5 max-sm:[&_th_button>span]:hidden")}>
            <thead className="text-[12.5px] text-dim sm:text-[12px]">
              <tr className="border-b border-line">
                <SortTh quiet label="Player" {...sp("player")} align="left" className={cx("py-2 text-left font-medium", nfl ? "pl-5" : "px-5")} />
                <SortTh quiet label={td ? "TD" : nfl ? "Result" : market.short ?? market.label} {...sp("val")} align="center" className={cx("text-center font-medium", nfl ? "w-[54px] px-1" : "px-1 sm:px-2")} />
                {showLine && <SortTh quiet label="Line" {...sp("line")} align="center" className="w-[42px] px-1 text-center font-medium" />}
                {showOdds && <SortTh quiet label="Odds" {...sp("odds")} align="center" className="w-[48px] px-1 text-center sm:w-[46px] font-medium" />}
                <SortTh quiet label="Avg" {...sp("avg")} align="center" className={cx("text-center font-medium", nfl ? "w-[44px] px-1 sm:w-[42px]" : "px-1 sm:px-2")} />
                {!nfl && <SortTh quiet label="Min" {...sp("min")} align="center" className="px-1 text-center sm:px-2 font-medium" />}
                <SortTh quiet label="Date" {...sp("date")} align="center" className={cx("text-center font-medium", nfl ? "w-[60px] pl-1 pr-3" : "pl-1 pr-3 sm:pl-3")} />
              </tr>
            </thead>
            <tbody>
              {sortRows(shown, { player: (r) => r.name, val: (r) => val(r.stats), avg: (r) => val(r.avg), line: (r) => faced(r)?.line ?? null, odds: (r) => oddsKey(faced(r)?.odds), min: (r) => r.min ?? 0, date: (r) => r.date }, srt).slice(0, open ? undefined : FIRST).map((r) => {
                const v = val(r.stats), a = val(r.avg), goal = target(r), f = faced(r), team = slate.teams[r.teamId];
                return (
                  <tr key={r.date + r.athleteId} className="border-b border-line/50 last:border-0">
                    <td title={r.name} className={cx("py-1.5", nfl ? "pl-5" : "w-full max-w-0 pl-5 pr-1 sm:pr-2")}>
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-fg">
                          {r.name.length > LONG_NAME ? brief(r) : <><span className="sm:hidden">{brief(r)}</span><span className="max-sm:hidden">{r.name}</span></>}
                        </span>
                        {team
                          ? <span role="img" aria-label={team.abbr} title={team.name} className={cx("flex shrink-0", nfl && "max-sm:hidden")}><TeamLogo team={team} size={18} /></span>
                          : <span className={cx("shrink-0 text-[11px] text-dim", nfl && "max-sm:hidden")}>{r.teamId.split("-")[1]}</span>}
                      </div>
                    </td>
                    <td className={cx("whitespace-nowrap text-center font-semibold tabular-nums", nfl ? "px-1" : "px-1 sm:px-2", v > goal ? "text-up" : v < goal || !nfl ? "text-down" : "text-muted")}>{v > goal ? "▲" : v < goal || !nfl ? "▼" : ""} {fmtLine(v)}</td>
                    {showLine && <td className="px-1 text-center tabular-nums text-fg">{f ? fmtLine(f.line) : <span className="text-dim">—</span>}</td>}
                    {showOdds && <td className="px-1 text-center tabular-nums text-muted">{f?.odds != null ? formatOdds(f.odds, fmt) : <span className="text-dim">—</span>}</td>}
                    <td className={cx("text-center tabular-nums text-muted", nfl ? "px-1" : "px-1 sm:px-2")}>{a.toFixed(1)}</td>
                    {!nfl && <td className="px-1 text-center sm:px-2 tabular-nums text-dim">{r.min}</td>}
                    <td className={cx("text-center tabular-nums text-dim", nfl ? "pl-1 pr-3" : "pl-1 pr-3 sm:pl-3")}><a href={espnGameHref(sport, r.date, opp.id)} target="_blank" rel="noopener noreferrer" title="Open on ESPN" className="hover:text-fg hover:underline">{r.date.slice(5).replace("-", "/")}</a></td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={6} className="px-4 py-4 text-center text-dim">No games yet.</td></tr>}
            </tbody>
          </table>
          {(open ? nfl && pool.length > shown.length : shown.length > FIRST) && (
            <button onClick={() => (open ? setLimit(limit + PAGE) : setOpen(true))} className="-mb-2 h-11 w-full border-t border-line text-[13px] font-semibold text-muted hover:bg-panel-2 hover:text-fg">Show {open ? Math.min(PAGE, pool.length - shown.length) : shown.length - FIRST} More</button>
          )}
        </div>
      )}
    </section>
  );
}

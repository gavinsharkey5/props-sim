"use client";
import { useEffect, useState } from "react";
import { defenseStats, type MarketDef } from "@/lib/markets";
import { dvpRankFor } from "@/lib/evaluate";
import { POS_GROUP_LABEL, posGroup, posGroupsFor, type PosGroup } from "@/lib/positions";
import type { Slate, Sport, Team } from "@/lib/types";
import { cx, fmtLine } from "../ui";
import { SortTh, sortControl, sortRows, type SortState } from "../sortable";

interface Row { date: string; athleteId: string; name: string; teamId: string; min?: number; stats: Record<string, number>; avg: Record<string, number> }

const NBA_STRIP: [string, string][] = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["fg3m", "3PM"]];
const CATCHER_STRIP: [string, string][] = [["rec_yds", "Rec Yds"], ["rec", "Rec"], ["rec_long", "Longest"], ["td", "TD"]];
/** The four ranks across the top, by position tab. */
const STRIP: Record<PosGroup, [string, string][]> = {
  G: NBA_STRIP, F: NBA_STRIP, C: NBA_STRIP,
  QB: [["pass_yds", "Pass Yds"], ["pass_td", "Pass TD"], ["pass_cmp", "Cmp"], ["rush_yds", "Rush Yds"]],
  RB: [["rush_yds", "Rush Yds"], ["rush_att", "Rush Att"], ["rec_yds", "Rec Yds"], ["td", "TD"]],
  WR: CATCHER_STRIP, TE: CATCHER_STRIP,
};
const PAGE = 20;

/** NFL: did the player have a chance in this market? (a carry for rushing, a target for receiving, a pass for passing) */
function hadChance(stats: string[], s: Record<string, number>) {
  return stats.some((k) =>
    k === "td" ? s.rush_att > 0 || s.tgt > 0
      : k.startsWith("pass") ? s.pass_att > 0
        : k.startsWith("rush") ? s.rush_att > 0
          : s.tgt > 0);
}

/** Rank colour: low rank = defense allows little (tough), high rank = soft. */
function rankCls(rank: number | undefined | null, n: number) {
  if (rank == null) return "text-dim";
  if (rank <= n / 3) return "text-down";
  if (rank > (2 * n) / 3) return "text-up";
  return "text-fg";
}
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][(n % 100 >= 11 && n % 100 <= 13) || n % 10 > 3 ? 0 : n % 10]}`;

export default function DefensePanel({ sport, slate, opp, pos, market, line }: { sport: Sport; slate: Omit<Slate, "props">; opp: Team; pos: string; market: MarketDef; line: number }) {
  const groups = posGroupsFor(sport);
  const own = posGroup(sport, pos) ?? groups[0];
  const [group, setGroup] = useState<PosGroup | undefined>(own);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [srt, setSrt] = useState<SortState>({ key: null, dir: -1 });
  const sp = sortControl(srt, setSrt, ["player"]);
  useEffect(() => setGroup(own), [own]);
  useEffect(() => setLimit(PAGE), [opp.id, group, market.key]);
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

  if (!group) {
    return (
      <section className="rounded-xl border border-line bg-panel p-4 text-sm text-muted">
        Defense vs position isn&apos;t available for {sport} yet.
      </section>
    );
  }

  const nfl = sport === "NFL";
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
  const what = POS_GROUP_LABEL[group];

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-strong">{opp.abbr} Defense vs</h2>
        <div className="flex rounded-lg border border-line bg-panel-2 p-0.5 text-xs">
          {groups.map((g) => (
            <button key={g} onClick={() => setGroup(g)} className={cx("rounded-md px-2.5 py-1", group === g ? "bg-bg font-semibold text-fg" : "text-muted hover:text-fg")}>{nfl ? g : POS_GROUP_LABEL[g]}</button>
          ))}
        </div>
      </div>

      {/* rank strip */}
      <div className="grid grid-cols-4 border-b border-line text-center">
        {STRIP[group].map(([k, label]) => (
          <div key={k} className={cx("px-2 py-2.5", stats.includes(k) && "bg-panel-2")}>
            <div className="text-[12px] font-medium text-muted">{label}</div>
            <div className={cx("text-[15px] font-bold tabular-nums", rankCls(ranks?.[k], n))}>{ranks?.[k] ? ord(ranks[k]) : "—"}</div>
            <div className="text-[11px] tabular-nums text-dim">{allowed?.[k] != null ? `${allowed[k].toFixed(1)} allowed` : ""}</div>
          </div>
        ))}
      </div>
      {mRank != null && (
        <div className="border-b border-line px-4 py-3">
          <div className="mb-1.5 flex justify-between text-[12px]">
            <span className="text-muted">{market.label} vs {what}</span>
            <span className={cx("font-semibold", rankCls(mRank, n))}>{ord(mRank)} of {n}</span>
          </div>
          <div className="relative h-2 rounded-full bg-gradient-to-r from-down via-yellow-500 to-up">
            <span className="absolute top-1/2 h-3.5 w-1.5 -translate-y-1/2 rounded bg-fg shadow" style={{ left: `calc(${((mRank - 1) / Math.max(1, n - 1)) * 100}% - 3px)` }} />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-dim"><span>Tough</span><span>Soft</span></div>
        </div>
      )}

      {/* recent games */}
      <div className="px-4 pb-1 pt-3">
        <div className="text-[12px] text-muted">
          Recent {what.toLowerCase()} vs {opp.abbr}
          {usable && shown.length > 0 && (
            <> · <b className="text-fg">{beat}/{shown.length}</b> beat their avg{!td && <> (<span className={diff >= 0 ? "text-up" : "text-down"}>{diff >= 0 ? "+" : ""}{diff.toFixed(1)}</span>)</>} · <b className="text-fg">{overLine}/{shown.length}</b> {td ? (market.key === "two_td" ? "scored 2+" : "scored") : `over ${fmtLine(line)}`}</>
          )}
        </div>
      </div>
      {!usable ? (
        <div className="px-4 pb-4 pt-2 text-[13px] text-dim">Not available for {market.label}.</div>
      ) : err ? (
        <div className="px-4 pb-4 pt-2 text-[13px] text-dim">Couldn&apos;t load box scores.</div>
      ) : rows == null ? (
        <div className="px-4 pb-4 pt-2 text-[13px] text-dim">Loading box scores…</div>
      ) : (
        <div className="max-h-[440px] overflow-y-auto">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-panel text-[12px] font-medium text-muted">
              <tr className="border-b border-line">
                <SortTh label="Player" {...sp("player")} align="left" className="px-4 py-2 text-left font-semibold" />
                <SortTh label={td ? "TD" : market.short ?? market.label} {...sp("val")} align="right" className={cx("px-2 text-right font-semibold", nfl && "whitespace-nowrap")} />
                <SortTh label="Avg" {...sp("avg")} align="right" className="px-2 text-right font-semibold" />
                {!nfl && <SortTh label="Min" {...sp("min")} align="right" className="px-2 text-right font-semibold" />}
                <SortTh label="Date" {...sp("date")} align="right" className="px-4 text-right font-semibold" />
              </tr>
            </thead>
            <tbody>
              {sortRows(shown, { player: (r) => r.name, val: (r) => val(r.stats), avg: (r) => val(r.avg), min: (r) => r.min ?? 0, date: (r) => r.date }, srt).map((r) => {
                const v = val(r.stats), a = val(r.avg), up = v > a;
                return (
                  <tr key={r.date + r.athleteId} className="border-b border-line/50 last:border-0">
                    <td className={cx("truncate px-4 py-1.5", nfl ? "max-w-[190px]" : "max-w-[150px]")}>
                      <span className="text-fg">{r.name}</span> <span className="text-[11px] text-dim">{slate.teams[r.teamId]?.abbr ?? r.teamId.split("-")[1]}</span>
                    </td>
                    <td className={cx("px-2 text-right font-semibold tabular-nums", up ? "text-up" : "text-down")}>{up ? "▲" : "▼"} {fmtLine(v)}</td>
                    <td className="px-2 text-right tabular-nums text-muted">{a.toFixed(1)}</td>
                    {!nfl && <td className="px-2 text-right tabular-nums text-dim">{r.min}</td>}
                    <td className="px-4 text-right tabular-nums text-dim">{r.date.slice(5).replace("-", "/")}</td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={nfl ? 4 : 5} className="px-4 py-4 text-center text-dim">No games yet.</td></tr>}
            </tbody>
          </table>
          {pool.length > shown.length && nfl && (
            <button onClick={() => setLimit(limit + PAGE)} className="h-10 w-full border-t border-line text-[13px] font-semibold text-muted hover:bg-panel-2 hover:text-fg">Show {Math.min(PAGE, pool.length - shown.length)} more</button>
          )}
        </div>
      )}
    </section>
  );
}

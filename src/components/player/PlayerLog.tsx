"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { hitRate, marketSeries, type Side } from "@/lib/evaluate";
import { MARKET_BY_KEY, marketOrder, marketsFor } from "@/lib/markets";
import type { PlayerLog as EspnLog } from "@/lib/data/espn";
import type { Sport } from "@/lib/types";
import GameChart from "./GameChart";
import MinutesCard from "./MinutesCard";
import UsageCard, { Check } from "./UsageCard";
import { MINUTES, minutesGames } from "@/lib/minutes";
import { passShare, usageKind, usageTabs, withUsageTabs } from "@/lib/usage";
import { useUsage } from "@/lib/useUsage";
import { STARTS_WAITING, onlyStarts, useStarts } from "@/lib/starts";
import { Headshot, TeamLogo, cx, fmtLine } from "../ui";

type Log = EspnLog & { season: number };
type Range = "l5" | "l10" | "l20" | "season" | "last";
const COUNT: Partial<Record<Range, number>> = { l5: 5, l10: 10, l20: 20 };

/** A player's games with no odds, for anyone without props today (a paper bet from a past game, for example). */
export default function PlayerLog({ sport, id, back, market, line: lineParam, side: startSide, empty }: { sport: Sport; id: string; back: ReactNode; market: string | null; line: string | null; side: Side; empty: ReactNode }) {
  const [log, setLog] = useState<Log | null>(); // null: nothing to show
  const [failed, setFailed] = useState(false); // he has an ESPN page, but it didn't load
  const [picked, setPicked] = useState(market);
  const [side, setSide] = useState<Side>(startSide);
  const [range, setRange] = useState<Range>("l10");
  const [behind, setBehind] = useState(false); // draws his team's passing yards behind his receiving yards
  const [startsOnly, setStartsOnly] = useState(false); // quarterbacks: only games he started
  const [lineText, setLineText] = useState(lineParam ?? "");
  useEffect(() => {
    let on = true;
    fetch(`/api/gamelog?${new URLSearchParams({ sport, player: id })}`)
      .then((r) => { if (on) setFailed(r.status >= 500); return r.ok ? (r.json() as Promise<Log>) : null; })
      .catch(() => { if (on) setFailed(true); return null; })
      .then((d) => { if (on) setLog(d); });
    return () => { on = false; };
  }, [sport, id]);
  const usage = useUsage(id, sport === "NFL");
  const starts = useStarts(id, sport === "NFL" && log?.player.pos === "QB");
  // phones: the market tabs scroll sideways, so bring the chosen one into view
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = tabs.current, on = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (box && on) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - 40;
  }, [picked, log]);

  if (log === undefined) return <div className="p-8 text-muted">{back && <div>{back}</div>}Loading…</div>;
  if (!log) return <div className="p-8 text-muted">{back && <div>{back}</div>}{failed ? "The game log couldn't be loaded. Reload to try again." : empty}</div>;

  const { player, teams, logs, season: cur } = log;
  const team = teams[player.teamId];
  // markets he has any numbers in, plus the one asked for (a paper bet can be on a market the site hides)
  const asked = market ? MARKET_BY_KEY[market] : undefined;
  const markets = marketsFor(sport).filter((m) => m.key !== "first_td" && m.model.type !== "none" && (m.key === market || marketSeries(logs, m).some((v) => v > 0)));
  if (asked && asked.model.type !== "none" && !markets.includes(asked)) markets.push(asked);
  markets.sort((a, b) => marketOrder(a.key, player.pos) - marketOrder(b.key, player.pos));
  const m = markets.find((x) => x.key === picked) ?? markets[0];
  const hasMinutes = sport === "NBA" && minutesGames(logs, cur).length > 0;
  const onMinutes = hasMinutes && picked === MINUTES;
  const extra = sport === "NFL" ? usageTabs(player.pos) : hasMinutes ? [{ key: MINUTES, label: "Minutes" }] : []; // tabs with no bet
  const onUsage = extra.some((x) => x.key === picked) ? usageKind(picked) : !m && usage?.length ? "snaps" : null; // a defender may have snaps and no markets
  const tabKey = onMinutes ? MINUTES : onUsage ?? m?.key;
  const header = (
    <header className="flex items-center gap-5 px-5 py-4">
      <div className="relative shrink-0 rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${team?.color ?? "var(--color-line)"}` }}>
        <Headshot name={player.name} color={team?.color} size={72} src={player.headshot} />
        {team && <span className="absolute -bottom-1 -right-1.5 flex rounded-full bg-bg p-0.5"><TeamLogo team={team} size={24} /></span>}
      </div>
      <div className="min-w-0">
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">{player.name}</h1>
        <p className="mt-1 text-[14px] text-muted">{[player.pos, team?.name].filter(Boolean).join(" · ")}</p>
      </div>
    </header>
  );
  if (!m && !onUsage) return <div className="pb-6 pt-2">{back}<div className="rounded-xl bg-panel">{header}<p className="px-5 pb-5 text-[14px] text-muted">No games this season or last.</p></div></div>;

  const vals = m ? marketSeries(logs, m) : [];
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
  const typed = parseFloat(lineText);
  const line = m?.binary ? 0.5 : isFinite(typed) ? typed : Math.floor(mean(vals.slice(-10))) + 0.5; // no line yet: near his last 10 average
  const started = starts && startsOnly ? onlyStarts(logs, starts) : null;
  const all = logs.flatMap((g, i) => (!started || started.games.includes(g) ? [i] : []));
  const startsCheck = starts && <Check label="Games Started" title="Only games he started at quarterback" on={startsOnly} set={setStartsOnly} />;
  const startsNote = started?.waiting ? STARTS_WAITING : undefined;
  const pick = (r: Range) => (r === "season" || r === "last" ? all.filter((i) => logs[i].season === (r === "season" ? cur : cur - 1)) : all.slice(-COUNT[r]!));
  const idx = pick(range), shown = idx.map((i) => vals[i]), hit = hitRate(shown, line, side);
  const canShare = sport === "NFL" && m?.key === "rec_yds" && !!usage?.some((g) => g.passYds);
  const behindNow = canShare && behind ? passShare(idx.map((i) => logs[i]), shown, usage!, (v) => (side === "over" ? v > line : v < line)) : null;
  const lean = (s: Side) => (m.binary ? (s === "over" ? "Yes" : "No") : s === "over" ? "Over" : "Under");
  const RANGES: [Range, string][] = [["l5", "Last 5"], ["l10", "Last 10"], ["l20", "Last 20"], ["season", "Season"], ["last", "Last Yr"]];

  return (
    <div className="pb-6 pt-2">
      {back}
      <div className="overflow-hidden rounded-xl bg-panel">
        {header}
        <div ref={tabs} role="tablist" aria-label="Market" className="no-scrollbar flex gap-x-1 overflow-x-auto border-y border-line px-2 sm:flex-wrap">
          {(sport === "NFL" ? withUsageTabs(markets, player.pos) : [...markets, ...extra]).map((x) => (
            <button key={x.key} role="tab" aria-selected={x.key === tabKey} onClick={() => { setPicked(x.key); setLineText(x.key === market ? lineParam ?? "" : ""); }}
              className={cx("h-11 shrink-0 whitespace-nowrap border-b-2 px-3 text-[14px] font-semibold", x.key === tabKey ? "border-strong text-strong" : "border-transparent text-muted hover:text-fg")}>{x.label}</button>
          ))}
        </div>
        {onUsage ? <UsageCard key={onUsage} kind={onUsage} games={usage && starts && startsOnly ? onlyStarts(usage, starts).games : usage} all={usage} season={cur} teams={teams} filters={startsCheck} note={startsNote} /> : onMinutes ? <MinutesCard games={logs} allGames={logs} season={cur} teams={teams} note={log.missing ? "One season couldn't be loaded. Reload to try again." : undefined} /> : <>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 pt-4">
          <div role="radiogroup" aria-label="Side" className="flex rounded-lg bg-bg p-1">
            {(["over", "under"] as Side[]).map((s) => (
              <button key={s} role="radio" aria-checked={side === s} onClick={() => setSide(s)} className={cx("h-9 rounded-md px-4 text-[14px] font-semibold", side === s ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>{lean(s)}</button>
            ))}
          </div>
          {!m.binary && (
            <label className="flex items-center gap-2 text-[13px] text-muted">Line
              <input inputMode="decimal" value={lineText} placeholder={fmtLine(line)} onChange={(ev) => setLineText(ev.target.value)} className="h-11 w-20 rounded-lg bg-bg px-3 text-[17px] font-bold tabular-nums text-strong outline-none placeholder:text-strong" />
            </label>
          )}
          <div>
            <h2 className="text-[16px] font-semibold text-strong">Hit {hit.hits} of {hit.n}</h2>
            <p className="mt-0.5 text-[13px] text-muted">{m.binary ? `${side === "over" ? "" : "No "}${m.label}` : `${lean(side)} ${fmtLine(line)} ${m.label}`}{shown.length > 0 && ` · Avg ${m.binary ? `${Math.round(mean(shown) * 100)}%` : mean(shown).toFixed(1)}`}{behindNow?.share != null && ` · ${Math.round(behindNow.share * 100)}% Share`}</p>
          </div>
          {canShare && <Check label="Team Pass Yds" title="Show his team's passing yards behind each bar" on={behind} set={setBehind} />}
          {startsCheck}
        </div>
        <div className="px-3 pt-3">
          <GameChart games={idx.map((i) => logs[i])} values={behindNow?.values ?? shown} inner={behindNow?.inner} line={line} teams={teams} side={side} unit={sport === "NBA" ? "min" : "snaps"} matchups={idx.map(() => null)} />
          {behindNow && <p className="mt-2 px-2 text-[12px] text-dim">Behind = Team Pass Yds · Green = {`${lean(side)} ${fmtLine(line)}`}</p>}
          {startsNote && <p role="status" className="mt-2 px-2 text-[12px] text-dim">{startsNote}</p>}
          {log.missing && <p role="status" className="mt-2 px-2 text-[12px] text-dim">One season couldn&apos;t be loaded. Reload to try again.</p>}
        </div>
        <div role="radiogroup" aria-label="Games" className="grid grid-cols-5 gap-1 p-3">
          {RANGES.map(([r, label]) => {
            const h = hitRate(pick(r).map((i) => vals[i]), line, side);
            return (
              <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cx("rounded-lg px-1 py-2 text-center", range === r ? "bg-panel-2" : "hover:bg-panel-2/60")}>
                <div className={cx("whitespace-nowrap text-[12.5px]", range === r ? "font-semibold text-strong" : "text-muted")}>{label}</div>
                <div className={cx("mt-0.5 text-[16px] font-bold tabular-nums", h.rate == null ? "text-dim" : h.rate >= 0.6 ? "text-pos" : "text-fg")}>{h.rate != null ? `${Math.round(h.rate * 100)}%` : "—"}</div>
                <div className="text-[11.5px] tabular-nums text-dim">{h.n ? `${h.hits}/${h.n}` : "No Games"}</div>
              </button>
            );
          })}
        </div>
        </>}
      </div>
    </div>
  );
}

"use client";
import Link from "next/link";
import { useMemo } from "react";
import FitRow from "@/components/FitRow";
import { SportTitleLogo } from "@/components/shell/nav";
import { TeamMark, cx, fmtTime } from "@/components/ui";
import type { SlateBase } from "@/lib/data/provider";
import { injuryBadge, injuryText } from "@/lib/injury";
import type { LineupGame, LineupPlayer, LineupTeam } from "@/lib/lineupBoard";
import { confirmFromPosts } from "@/lib/lineupAlerts";
import { shortName } from "@/lib/names";
import { normName } from "@/lib/projections";
import type { Game, Team } from "@/lib/types";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { useLineupPolling, useLineupStore, usePostPolling } from "@/store/lineups";

const OUT = /^(Out|Injured Reserve|Suspension)$/;
const etDay = (d: string | number) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const signed = (n: number) => (n === 0 ? "PK" : n > 0 ? `+${n}` : `${n}`);

/** Tonight's NBA starting fives, and who is questionable or out. */
export default function LineupsPage() {
  const sport = useApp((s) => s.sport);
  if (sport !== "NBA") return <div className="mx-auto max-w-[1100px] rounded-xl bg-panel p-10 text-center text-muted">Lineups are for NBA. Switch sport to see tonight&apos;s starters.</div>;
  return <Lineups />;
}

function Lineups() {
  useLineupPolling(true);
  usePostPolling();
  const { games: board, posts, source, at, failed } = useLineupStore();
  const games = useMemo(() => board && confirmFromPosts(board, posts), [board, posts]);
  const { slate } = useSportData("NBA");
  const teams = games?.flatMap((g) => [g.away, g.home]) ?? [];
  const confirmed = teams.filter((t) => t.confirmed).length;
  return (
    <div className="mx-auto max-w-[1400px] space-y-5 pb-6 pt-2">
      <div>
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport="NBA" /> Lineups</h1>
        <FitRow className="mt-1 gap-2 whitespace-nowrap text-[14px] text-muted">
          <span>{!games ? (failed ? "Couldn't load lineups" : "Loading lineups…") : `${confirmed} of ${teams.length} teams confirmed`}</span>
          {at && <span>· Updated {fmtTime(at)}</span>}
          {source && <span>· {source}</span>}
          {games && failed && <span className="text-warn">· Can&apos;t refresh right now</span>}
        </FitRow>
      </div>
      {games?.length === 0 && <div className="rounded-xl bg-panel p-10 text-center text-muted">No NBA lineups posted for today.</div>}
      {!games && failed && <div className="rounded-xl bg-panel p-10 text-center text-muted">Lineups aren&apos;t loading. Trying again every minute.</div>}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {games?.map((g) => <GameCard key={`${g.away.abbr}-${g.home.abbr}`} g={g} slate={slate} />)}
      </div>
    </div>
  );
}

function GameCard({ g, slate }: { g: LineupGame; slate?: SlateBase }) {
  const teamOf = (abbr: string) => Object.values(slate?.teams ?? {}).find((t) => t.abbr === abbr);
  const away = teamOf(g.away.abbr), home = teamOf(g.home.abbr);
  // the lineups are today's, so tomorrow's game between the same teams doesn't count
  const game: Game | undefined = slate?.games.find((x) => x.awayId === away?.id && x.homeId === home?.id && etDay(x.start) === etDay(Date.now()));
  return (
    <section aria-label={`${away?.name ?? g.away.abbr} at ${home?.name ?? g.home.abbr}`} className="flex flex-col overflow-hidden rounded-xl bg-panel">
      <FitRow className="mx-4 items-center justify-between gap-3 whitespace-nowrap py-2.5 text-[13px] text-muted">
        <span className="font-semibold text-fg">{game ? fmtTime(game.start) : g.time}</span>
        {game && <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5"><TeamMark team={game.spread > 0 ? away : home} size={16} /> {signed(-Math.abs(game.spread))}</span>
          {game.total > 0 && <span>O/U {game.total}</span>}
        </span>}
      </FitRow>
      <div className="grid flex-1 grid-cols-2 divide-x divide-line border-t border-line">
        <TeamColumn t={g.away} team={away} slate={slate} />
        <TeamColumn t={g.home} team={home} slate={slate} />
      </div>
      <GameNews g={g} />
    </section>
  );
}

const MAX_POSTS = 3;

/** @UnderdogNBA's newest posts about either team. Lineup posts drop off once that lineup is confirmed above. */
function GameNews({ g }: { g: LineupGame }) {
  const posts = useLineupStore((s) => s.posts);
  const sides = [g.away, g.home];
  const mine = posts.filter((p) => {
    const about = sides.filter((t) => p.teams.includes(t.abbr));
    return about.length > 0 && !(/^lineup alert/i.test(p.text) && about.every((t) => t.confirmed));
  }).slice(0, MAX_POSTS);
  if (!mine.length) return null;
  return (
    <div className="border-t border-line px-4 py-2.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-dim">Underdog NBA on X</h3>
      <ul>
        {mine.map((p) => (
          <li key={p.id}>
            <a href={`https://x.com/UnderdogNBA/status/${p.id}`} target="_blank" rel="noopener noreferrer" className="flex gap-2.5 py-1 text-[13px] leading-snug text-fg hover:text-strong hover:underline">
              <span className="w-14 shrink-0 whitespace-nowrap text-[12px] leading-[18px] text-dim">{fmtTime(p.at)}</span><span className="min-w-0">{p.text}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TeamColumn({ t, team, slate }: { t: LineupTeam; team?: Team; slate?: SlateBase }) {
  const ids = useMemo(() => new Map(Object.values(slate?.players ?? {}).filter((p) => p.teamId === team?.id).map((p) => [normName(p.name), p.id])), [slate, team?.id]);
  const names = [...t.starters, ...t.sidelined].map((p) => p.name);
  const row = (p: LineupPlayer, under = false) => <PlayerRow key={p.name} p={p} id={ids.get(normName(p.name))} names={names} under={under} />;
  const out = t.sidelined.filter((p) => OUT.test(p.status ?? "")), unsure = t.sidelined.filter((p) => !OUT.test(p.status ?? ""));
  return (
    <div className="min-w-0">
      <FitRow className="mx-3 items-center gap-2 whitespace-nowrap py-2.5 sm:mx-4">
        <TeamMark team={team} size={26} />
        <span className="text-[17px] font-bold text-strong">{t.abbr}</span>
        {team?.record && <span className="text-[12px] text-muted">{team.record}</span>}
      </FitRow>
      <div className={cx("flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-[12px] font-semibold sm:px-4", t.confirmed ? "bg-pos/15 text-up" : "bg-warn/15 text-warn")}>
        <span className={cx("h-2 w-2 rounded-full", t.confirmed ? "bg-pos" : "bg-warn")} />{t.confirmed ? "Confirmed" : "Pending"}{t.confirmedBy && <span className="font-normal" title={`Confirmed by ${t.confirmedBy}'s post at ${fmtTime(t.confirmedAt!)}`}>· {t.confirmedBy}</span>}
      </div>
      <div className="px-3 pb-3 pt-2 sm:px-4">
        <ul>{t.starters.map((p) => row(p))}</ul>
        {!t.starters.length && <p className="py-1 text-[13px] text-muted">No starters posted yet.</p>}
        {unsure.length > 0 && <><h3 className="mt-3 text-[11px] font-bold uppercase tracking-wider text-warn">Questionable</h3><ul>{unsure.map((p) => row(p))}</ul></>}
        {out.length > 0 && <><h3 className="mt-3 text-[11px] font-bold uppercase tracking-wider text-down">Out</h3><ul>{out.map((p) => row(p, true))}</ul></>}
      </div>
    </div>
  );
}

/** "PG  J. Fears  Q". On computers the injury shows too; everywhere it's in the hover text. Players with props link to their page. */
function PlayerRow({ p, id, names, under }: { p: LineupPlayer; id?: string; names: string[]; under?: boolean /* the Out heading already says it */ }) {
  const [badge, cls] = p.status && !(under && p.status === "Out") ? injuryBadge(p.status) : ["", ""];
  const tip = p.status ? injuryText({ status: p.status, injury: p.injury, back: p.back, date: "" }) : undefined;
  const short = shortName(p.name, names);
  const name = <><span className="sm:hidden">{short}</span><span className="max-sm:hidden">{p.name}</span></>;
  return (
    <li title={tip && `${p.name}: ${tip}`}>
      <FitRow className="items-center gap-2 whitespace-nowrap py-[3px] text-[14px]">
        <span className="w-5 shrink-0 text-[11px] font-bold text-dim">{p.pos}</span>
        {id ? <Link href={`/player/${id}`} className="font-medium text-strong hover:underline">{name}</Link> : <span className="font-medium text-fg">{name}</span>}
        {badge && <span aria-label={tip} className={cx("rounded px-1.5 text-[10px] font-extrabold leading-[16px] tracking-wide", cls)}>{badge}</span>}
        {p.injury && <span className="min-w-0 truncate text-[12px] text-muted max-sm:hidden">{p.injury}{p.back && ` · back ~${p.back}`}</span>}
      </FitRow>
    </li>
  );
}

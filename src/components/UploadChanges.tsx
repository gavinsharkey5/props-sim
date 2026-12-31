"use client";
import { useMemo, useState } from "react";
import { localDay } from "@/lib/archive/client";
import { pulledTime } from "@/lib/oddsAge";
import { markPlays } from "@/lib/playsPage";
import { projectionChanges, setBefore, type GameChange, type PlayerChange, type ProjectionChanges } from "@/lib/projectionChanges";
import type { Sport } from "@/lib/types";
import { useLinkedSets } from "@/lib/useProjections";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import type { UploadStatus } from "@/store/upload";
import FitRow from "./FitRow";
import { GameMark, TeamMark, cx } from "./ui";

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const num = (key: string, x: number) => x.toFixed(key.endsWith("_td") ? 2 : key.endsWith("_yds") ? 0 : 1);
/** "Rush Yds" then "Att": the second stat drops the word it shares with the first, so the name has room. */
const label = (stats: PlayerChange["stats"], i: number) => { const l = stats[i].label, word = l.split(" ")[0] + " "; return i && stats[0].label.startsWith(word) ? l.slice(word.length) : l; };

const PLAYS = {
  on: ["On Plays", "bg-pos-soft text-pos", "Has a bet on the Plays page"],
  new: ["New Play", "bg-pos text-on-accent", "Has a bet on the Plays page now, but not with the last file"],
  off: ["Off Plays", "bg-warn/15 text-warn", "Had a bet on the Plays page with the last file, but not now"],
} as const;

/** One line: logo, name, then each number before and after. */
function PlayerRow({ sport, p, cards }: { sport: Sport; p: PlayerChange; cards?: boolean }) {
  const team = Object.values(useData((s) => s.slates[sport])?.teams ?? {}).find((t) => t.abbr === p.team);
  return (
    <li>
      <FitRow className={cx(cards ? "min-h-[25px] sm:min-h-[32px]" : "min-h-[25px]", "items-center gap-1.5 whitespace-nowrap text-[13px] sm:gap-2")}>
        <TeamMark team={team} size={16} />
        <span className="shrink-0 font-medium text-fg sm:min-w-0 sm:shrink sm:truncate" title={p.name}>{p.name}</span>
        {p.plays && <span title={PLAYS[p.plays][2]} className={cx("shrink-0 rounded-[3px] px-1 text-[9.5px] font-semibold leading-[14px]", PLAYS[p.plays][1])}>{PLAYS[p.plays][0]}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-2.5 pl-1 tabular-nums sm:gap-3">
          {p.stats.map((m, i) => (
            <span key={m.key} className={cx("text-right text-dim", cards ? cx("sm:text-left", p.kind === "moved" && (sport === "NBA" ? "sm:w-[108px]" : "sm:w-[128px]")) : sport === "NBA" ? "sm:min-w-[108px]" : i > 0 && "sm:min-w-[104px]")}>
              {p.kind === "moved" ? <>{label(p.stats, i)} {num(m.key, m.from!)} → <b className={cx("font-semibold", m.to! > m.from! ? "text-pos" : "text-neg")}>{num(m.key, m.to!)}</b></>
                : p.kind === "in" ? <><b className="font-semibold text-pos">Added</b> · {m.label} {num(m.key, m.to!)}</>
                : <><b className="font-semibold text-neg">Removed</b> · was {m.label} {num(m.key, m.from!)}</>}
            </span>
          ))}
          {/* keeps the first number of every row in one column */}
          {cards && p.kind === "moved" && p.stats.length === 1 && <span aria-hidden className={cx("hidden sm:block", sport === "NBA" ? "sm:w-[108px]" : "sm:w-[128px]")} />}
        </span>
      </FitRow>
    </li>
  );
}

const PER_GAME = 5;
function Game({ sport, g, cards }: { sport: Sport; g: GameChange; cards?: boolean }) {
  const teams = useData((s) => s.slates[sport])?.teams;
  const [all, setAll] = useState(false);
  const extra = g.players.length - PER_GAME;
  return (
    <section className={cx("border-t border-line pb-1.5", cards && "min-w-0 sm:overflow-hidden sm:rounded-lg sm:border")}>
      <h3 className={cx("mb-1 flex h-8 items-center justify-between bg-panel-2/60", cards && "sm:h-10 sm:border-b sm:border-line sm:px-3", "px-4 text-[12.5px] text-muted")}><GameMark away={teams?.[g.awayId]} home={teams?.[g.homeId]} size={20} /><span>{pulledTime(g.start, Date.now())}</span></h3>
      {g.teamsOut.map((t) => <p key={t} className="px-4 text-[13px] leading-[25px] text-warn">{t} is not in this file</p>)}
      {g.teamsIn.map((t) => <p key={t} className="px-4 text-[13px] leading-[25px] text-pos">{t} added</p>)}
      <ul className={cx("px-4", cards && "sm:px-3")}>{(all ? g.players : g.players.slice(0, PER_GAME)).map((p) => <PlayerRow key={`${p.team}|${p.name}`} sport={sport} p={p} cards={cards} />)}</ul>
      {extra > 0 && <button onClick={() => setAll(!all)} aria-expanded={all} className="mx-4 h-7 text-[12.5px] font-semibold text-muted hover:text-fg">{all ? "Show Less" : `Show ${extra} More`}</button>}
    </section>
  );
}

/** What this file changed from the day's previous one, by game. */
export function Changes({ sport, found, compared, cards, link }: { sport: Sport; found: ProjectionChanges; compared?: UploadStatus["compared"]; cards?: boolean /* a card per game, side by side where there is room; off in the narrow upload card */; link?: React.ReactNode /* at the end of the title row */ }) {
  const slate = useData((s) => s.slates[sport]), props = useData((s) => s.odds[sport])?.props;
  const grid = useApp((s) => s.grid), edgePrefs = useApp((s) => s.edgePrefs), settings = useApp((s) => s.settings), overrides = useApp((s) => s.overrides), filters = useApp((s) => s.filters);
  // worked out here, so the marks follow the Min Edge box and the odds while the card is open
  const c = useMemo(() => (slate && props && compared ? markPlays(found, compared.before, compared.after, slate, props, { grid, edgePrefs, settings, overrides, filters }) : found), [found, compared, slate, props, grid, edgePrefs, settings, overrides, filters]);
  if (!c.games.length) return <p className="border-t border-line px-4 py-2.5 text-[13.5px] text-muted">No big changes since {clock(c.since)}</p>;
  return (
    <div className={cards ? undefined : "max-h-[55vh] overflow-y-auto overscroll-contain"}>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 text-[13.5px]"><h2 className="font-semibold text-strong">Changes Since {clock(c.since)}</h2>{link}</div>
      {cards
        ? <div className={cx("grid sm:gap-3 sm:px-3 sm:pb-3", c.games.length > 1 ? "sm:grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))]" : "sm:mx-auto sm:max-w-[640px]")}>{c.games.map((g) => <Game key={g.gameId} sport={sport} g={g} cards />)}</div>
        : c.games.map((g) => <Game key={g.gameId} sport={sport} g={g} />)}
    </div>
  );
}

/** What one of today's files changed from the one before it, as things stood when it went up. Null: a blend, or the games haven't loaded. `found` null: the day's first file. */
export function useUploadChanges(sport: Sport, id: string | null | undefined) {
  const sets = useLinkedSets(sport), slate = useData((s) => s.slates[sport]);
  return useMemo(() => {
    const cur = sets.find((s) => s.id === id);
    if (!cur || cur.blend || cur.sample || !slate) return null;
    const before = setBefore(sets, cur, localDay);
    if (!before) return { found: null, count: 0, compared: undefined };
    const found = projectionChanges(sport, before, cur.rows, slate, Date.parse(cur.createdAt), true);
    return { found, count: found.games.reduce((n, g) => n + g.players.length + g.teamsOut.length + g.teamsIn.length, 0), compared: { before: before.rows, after: cur.rows } };
  }, [sets, slate, sport, id]);
}

export const changeText = (n: number) => (n ? `${n} Change${n === 1 ? "" : "s"}` : "No Big Changes");

/** Projections page: opens what one file changed. */
export function FileChanges({ sport, id, inUse }: { sport: Sport; id: string; inUse: boolean }) {
  const c = useUploadChanges(sport, id);
  const [open, setOpen] = useState(false);
  if (!c) return null;
  if (!c.found) return <p className="w-full text-[13px] text-dim">First file today, so nothing to compare</p>;
  if (!c.count) return <p className="w-full text-[13px] text-dim">No big changes since {clock(c.found.since)}</p>;
  return (
    <div className="w-full">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="h-8 text-[13px] font-semibold text-fg underline-offset-2 hover:underline">{open ? "Hide Changes" : `See ${changeText(c.count)} Since ${clock(c.found.since)}`}</button>
      {/* the Plays marks use today's prices and the file in use, so older files go without */}
      {open && <div className="mt-1 overflow-hidden rounded-lg border border-line bg-panel"><Changes sport={sport} found={c.found} compared={inUse ? c.compared : undefined} cards /></div>}
    </div>
  );
}

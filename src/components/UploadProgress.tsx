"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { UPLOAD_STEPS, useUpload, type UploadStatus } from "@/store/upload";
import { useApp } from "@/store/app";
import { markPlays } from "@/lib/playsPage";
import { IX } from "./icons";
import { useData } from "@/store/data";
import type { GameChange, PlayerChange, ProjectionChanges } from "@/lib/projectionChanges";
import type { Sport } from "@/lib/types";
import FitRow from "./FitRow";
import { GameMark, TeamMark, cx } from "./ui";

/** How long the finished card stays, counted only while the tab is in view. */
const STAY = 15;

function Mark({ state }: { state: "busy" | "done" | "warn" | "error" }) {
  if (state === "busy") return <span className="h-6 w-6 shrink-0 animate-spin rounded-full border-[3px] border-line-2 border-t-pos motion-reduce:animate-none" />;
  return (
    <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full text-bg", state === "done" ? "bg-pos" : state === "warn" ? "bg-warn" : "bg-neg")}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={state === "done" ? "M5 13l4.5 4.5L19 7" : "M12 5v9M12 19v.01"} />
      </svg>
    </span>
  );
}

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
function PlayerRow({ sport, p }: { sport: Sport; p: PlayerChange }) {
  const team = Object.values(useData((s) => s.slates[sport])?.teams ?? {}).find((t) => t.abbr === p.team);
  return (
    <li>
      <FitRow className="min-h-[25px] items-center gap-1.5 whitespace-nowrap text-[13px] sm:gap-2">
        <TeamMark team={team} size={16} />
        <span className="shrink-0 font-medium text-fg sm:min-w-0 sm:shrink sm:truncate" title={p.name}>{p.name}</span>
        {p.plays && <span title={PLAYS[p.plays][2]} className={cx("shrink-0 rounded-[3px] px-1 text-[9.5px] font-semibold leading-[14px]", PLAYS[p.plays][1])}>{PLAYS[p.plays][0]}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-2.5 pl-1 tabular-nums sm:gap-3">
          {p.stats.map((m, i) => (
            <span key={m.key} className={cx("text-right text-dim", sport === "NBA" ? "sm:min-w-[108px]" : i > 0 && "sm:min-w-[104px]")}>
              {p.kind === "moved" ? <>{label(p.stats, i)} {num(m.key, m.from!)} → <b className={cx("font-semibold", m.to! > m.from! ? "text-pos" : "text-neg")}>{num(m.key, m.to!)}</b></>
                : p.kind === "in" ? <><b className="font-semibold text-pos">Added</b> · {m.label} {num(m.key, m.to!)}</>
                : <><b className="font-semibold text-neg">Removed</b> · was {m.label} {num(m.key, m.from!)}</>}
            </span>
          ))}
        </span>
      </FitRow>
    </li>
  );
}

const PER_GAME = 5;
function Game({ sport, g }: { sport: Sport; g: GameChange }) {
  const teams = useData((s) => s.slates[sport])?.teams;
  const [all, setAll] = useState(false);
  const extra = g.players.length - PER_GAME;
  return (
    <section className="border-t border-line pb-1.5">
      <h3 className="mb-1 flex h-8 items-center justify-between bg-panel-2/60 px-4 text-[12.5px] text-muted"><GameMark away={teams?.[g.awayId]} home={teams?.[g.homeId]} size={20} /><span>{clock(g.start)}</span></h3>
      {g.teamsOut.map((t) => <p key={t} className="px-4 text-[13px] leading-[25px] text-warn">{t} is not in this file</p>)}
      {g.teamsIn.map((t) => <p key={t} className="px-4 text-[13px] leading-[25px] text-pos">{t} added</p>)}
      <ul className="px-4">{(all ? g.players : g.players.slice(0, PER_GAME)).map((p) => <PlayerRow key={`${p.team}|${p.name}`} sport={sport} p={p} />)}</ul>
      {extra > 0 && <button onClick={() => setAll(!all)} aria-expanded={all} className="mx-4 h-7 text-[12.5px] font-semibold text-muted hover:text-fg">{all ? "Show Less" : `Show ${extra} More`}</button>}
    </section>
  );
}

/** What this file changed from the day's previous one, by game. */
function Changes({ sport, found, compared }: { sport: Sport; found: ProjectionChanges; compared: UploadStatus["compared"] }) {
  const slate = useData((s) => s.slates[sport]), props = useData((s) => s.odds[sport])?.props;
  const grid = useApp((s) => s.grid), edgePrefs = useApp((s) => s.edgePrefs), settings = useApp((s) => s.settings), overrides = useApp((s) => s.overrides), filters = useApp((s) => s.filters);
  // worked out here, so the marks follow the Min Edge box and the odds while the card is open
  const c = useMemo(() => (slate && props && compared ? markPlays(found, compared.before, compared.after, slate, props, { grid, edgePrefs, settings, overrides, filters }) : found), [found, compared, slate, props, grid, edgePrefs, settings, overrides, filters]);
  if (!c.games.length) return <p className="border-t border-line px-4 py-2.5 text-[13.5px] text-muted">No big changes since {clock(c.since)}</p>;
  return (
    <div className="max-h-[55vh] overflow-y-auto overscroll-contain">
      <h2 className="border-t border-line px-4 py-2 text-[13.5px] font-semibold text-strong">Changes Since {clock(c.since)}</h2>
      {c.games.map((g) => <Game key={g.gameId} sport={sport} g={g} />)}
    </div>
  );
}

/** Progress of a projections upload, on every page: a bar that follows the real steps, then a clear finish. */
export default function UploadProgress() {
  const { status: s, close } = useUpload();
  const total = UPLOAD_STEPS.length;
  const done = !!s && !s.error && s.step >= total;
  const changed = !!s?.changes?.games.length;
  const fades = done && !s.unsaved && !changed; // a list of changes stays until it's closed
  useEffect(() => {
    if (!fades) return;
    let seen = 0;
    const t = setInterval(() => { if (document.visibilityState === "visible" && ++seen >= STAY) close(); }, 1000);
    return () => clearInterval(t);
  }, [fades, s, close]);
  if (!s) return null;

  const state = s.error ? "error" : !done ? "busy" : s.unsaved ? "warn" : "done";
  const time = s.loadedAt && clock(s.loadedAt);
  const pct = done ? 100 : Math.round(((s.step + 0.5) / total) * 100);
  return (
    <div className="pointer-events-none fixed inset-x-3 top-[calc(var(--view-y,0px)+64px)] z-50 flex justify-center">
      <div role={s.error ? "alert" : "status"} className={cx("pointer-events-auto w-full overflow-hidden rounded-xl border bg-panel shadow-2xl", changed ? (s.sport === "NBA" ? "max-w-[480px]" : "max-w-[510px]") : "max-w-[420px]", state === "done" ? "border-pos" : state === "warn" ? "border-warn" : state === "error" ? "border-neg" : "border-line-2")}>
        <div className="flex items-start gap-3 p-4">
          <Mark state={state} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3 leading-6">
              <p className="text-[15px] font-semibold text-strong">
                {s.error ? `${s.sport} Projections Not Loaded` : done ? `${s.sport} Projections Loaded` : `Loading ${s.sport} Projections`}
              </p>
              {done && time && <span className="shrink-0 whitespace-nowrap text-[13px] text-dim">{time}</span>}
            </div>
            <p className="mt-0.5 text-[13.5px] text-muted">
              {s.error ?? (done ? <><b className="font-semibold text-fg">{s.matched}</b> of {s.players} players have props today</> : `Step ${s.step + 1} of ${total}: ${UPLOAD_STEPS[s.step]}`)}
            </p>
            {s.unsaved && <p className="mt-1 text-[13.5px] text-warn">The board is updated, but the file didn&apos;t save, so Paper Trades won&apos;t use it. Upload it again to retry.</p>}
            {s.error && <p className="mt-1 truncate text-[13px] text-dim">{s.file}</p>}
            {s.error && <Link href="/projections" onClick={close} className="mt-1 inline-block text-[13.5px] font-semibold text-fg underline underline-offset-2">Open Projections</Link>}
          </div>
          {(done || s.error) && <button onClick={close} aria-label="Close" className="relative -mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted after:absolute after:-inset-1.5 hover:bg-panel-2 hover:text-fg"><IX className="h-4 w-4" /></button>}
        </div>
        {!s.error && (
          <div role="progressbar" aria-label="Loading projections" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 bg-panel-2">
            <div className={cx("h-full transition-[width] duration-300 motion-reduce:transition-none", state === "warn" ? "bg-warn" : "bg-pos")} style={{ width: `${pct}%` }} />
          </div>
        )}
        {done && s.changes && <Changes key={s.loadedAt} sport={s.sport} found={s.changes} compared={s.compared} />}
      </div>
    </div>
  );
}

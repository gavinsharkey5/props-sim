"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IChevronDown, IDownload } from "@/components/icons";
import { TAB_BAR, tabCls } from "@/components/plays/common";
import { SportTitleLogo } from "@/components/shell/nav";
import { TeamLogo, cx } from "@/components/ui";
import { TEAM_DATA } from "@/lib/mock/teams";
import { SIDES, type SnapSide, type TeamSnaps } from "@/lib/snapCounts";
import type { RedZoneShow, TeamRedZone } from "@/lib/redZone";
import type { TeamTargets } from "@/lib/targets";
import { teamByAbbr } from "@/lib/teams";
import type { Team } from "@/lib/types";
import SnapTable from "./SnapTable";

const TEAM_KEY = "propsim-snaps-team";
const TEAMS = TEAM_DATA.NFL.map(([a]) => teamByAbbr("NFL", a)!).sort((a, b) => a.name.localeCompare(b.name));
const BOX = "h-10 rounded-lg border border-line bg-panel text-[14px] font-semibold text-fg";

export type Kind = "snaps" | "targets" | "redzone";
const SHOW: [RedZoneShow, string][] = [["all", "All"], ["rush", "Carries"], ["targets", "Targets"]];
const COPY = {
  snaps: { title: "Snap Counts", sub: "Snaps and share of team snaps by week", what: "snap counts", fail: "Snap counts aren't loading. Reload to try again." },
  targets: { title: "Targets", sub: "Targets and share of team targets by week", what: "targets", fail: "Targets aren't loading. Reload to try again." },
  redzone: { title: "Red Zone", sub: "Red zone plays and share of the team's by week", what: "red zone plays", fail: "Red zone plays aren't loading. Reload to try again." },
};
interface Loaded { seasons: number[]; updated: string; view: TeamSnaps | TeamTargets | TeamRedZone }
const fmtUpdated = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Every player's snaps, targets or red zone plays and his share of the team's, week by week, for one team and season. The choices live in the address. */
export default function SnapCounts({ kind }: { kind: Kind }) {
  const copy = COPY[kind];
  const params = useSearchParams(), router = useRouter();
  const [last, setLast] = useState<string | null>(); // the team viewed last; undefined until read
  useEffect(() => { let t: string | null = null; try { t = localStorage.getItem(TEAM_KEY); } catch { /* storage blocked */ } setLast(t); }, []);
  const known = (a: string | null | undefined) => TEAMS.find((t) => t.abbr === a);
  const team = known(params.get("team")) ?? (last === undefined ? undefined : known(last) ?? TEAMS[0]);
  const asked = params.get("season") ?? "";
  const side: SnapSide = params.get("side") === "defense" ? "defense" : "offense";

  const show = SHOW.find(([k]) => k === params.get("show"))?.[0] ?? "all";

  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const abbr = team?.abbr;
  useEffect(() => {
    if (!abbr) return;
    const stop = new AbortController();
    setLoading(true); setFailed(false);
    fetch(`/api/${kind}?${new URLSearchParams({ team: abbr, ...(asked && { season: asked }) })}`, { signal: stop.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Loaded>; })
      .then((d) => { setData(d); setLoading(false); })
      .catch(() => { if (stop.signal.aborted) return; setFailed(true); setLoading(false); });
    try { localStorage.setItem(TEAM_KEY, abbr); } catch { /* ignore */ }
    return () => stop.abort();
  }, [abbr, asked, kind]);

  const season = data?.view.season;
  const go = (change: Record<string, string>) => {
    if (!team) return;
    const next = { team: team.abbr, ...((asked || season) && { season: asked || String(season) }), ...(kind === "snaps" && { side }), ...(kind === "redzone" && show !== "all" && { show }), ...change };
    router.replace(`/${kind}?${new URLSearchParams(next)}`, { scroll: false });
  };
  const newest = data?.seasons[0];
  const shownSeason = data?.seasons.includes(Number(asked)) ? Number(asked) : season;

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 pb-6 pt-2">
      <div>
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport="NFL" /> {copy.title}</h1>
        <p className="mt-1 text-[14px] text-muted max-sm:whitespace-nowrap max-sm:text-[13px]">{copy.sub}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <TeamPick team={team} onPick={(t) => go({ team: t })} />
        <select aria-label="Season" value={shownSeason ?? ""} disabled={!data} onChange={(ev) => go({ season: ev.target.value })} className={cx(BOX, "shrink-0 px-2.5 outline-none")}>
          {!data && <option value="">Season</option>}
          {data?.seasons.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <a href={shownSeason ? `/api/${kind}/csv?season=${shownSeason}` : undefined} download aria-label="Download CSV" title={`Every team's ${shownSeason ?? ""} ${copy.what}`}
          className={cx(BOX, "inline-flex shrink-0 items-center gap-2 px-3 hover:bg-panel-2 sm:order-last sm:ml-auto", !shownSeason && "pointer-events-none opacity-50")}>
          <IDownload className="h-4 w-4" /><span className="max-sm:hidden">Download CSV</span>
        </a>
        {kind === "snaps" && <div role="tablist" aria-label="Side of the ball" className={cx("flex max-sm:w-full", TAB_BAR)}>
          {SIDES.map((s) => <button key={s} role="tab" aria-selected={side === s} onClick={() => go({ side: s })} className={cx(tabCls(side === s), "max-sm:flex-1")}>{s === "offense" ? "Offense" : "Defense"}</button>)}
        </div>}
        {kind === "redzone" && <div role="tablist" aria-label="Plays" className={cx("flex max-sm:w-full", TAB_BAR)}>
          {SHOW.map(([k, label]) => <button key={k} role="tab" aria-selected={show === k} onClick={() => go({ show: k })} className={cx(tabCls(show === k), "max-sm:flex-1")}>{label}</button>)}
        </div>}
      </div>
      {failed && <div className="rounded-xl bg-panel p-10 text-center text-muted">{copy.fail}</div>}
      {!failed && !data && <div className="rounded-xl bg-panel p-10 text-center text-muted">Loading {copy.what}…</div>}
      {!failed && data && (
        <div className={cx("transition-opacity", loading && "opacity-50")} aria-busy={loading}>
          {/* the player page covers this season and last */}
          <SnapTable kind={kind === "redzone" ? `redzone-${show}` : kind} weeks={data.view.weeks} side={"rush" in data.view ? data.view[show] : "targets" in data.view ? data.view.targets : data.view[side]} links={data.view.season >= newest! - 1} color={teamByAbbr("NFL", data.view.team)?.color} />
        </div>
      )}
      <p className="text-[12px] text-dim">
        {kind === "redzone" && <>Red Zone = From the 20-Yard Line In · {show === "all" ? "Counts Passes, Carries and Targets" : show === "rush" ? "Counts Carries" : "Counts Targets"} · No Sacks or 2-Point Tries<br /></>}
        {data && season === newest && <>Updated {fmtUpdated(data.updated)} · </>}
        Data: <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noreferrer" className="underline hover:text-fg">nflverse</a> {kind === "snaps" && " / Pro Football Reference"} (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline hover:text-fg">CC BY 4.0</a>)
      </p>
    </div>
  );
}

/** A browser menu can't show logos, so this one draws its own list. */
function TeamPick({ team, onPick }: { team?: Team; onPick: (abbr: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = box.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    on?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); button.current?.focus(); }
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const all = [...(box.current?.querySelectorAll<HTMLElement>("[aria-pressed]") ?? [])];
      all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
    };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={box} className="relative min-w-0 max-sm:flex-1">
      <button ref={button} type="button" aria-haspopup="true" aria-expanded={open} aria-label={`Team: ${team?.name ?? ""}`} onClick={() => setOpen(!open)} className={cx(BOX, "flex w-full items-center gap-2 px-2.5 hover:bg-panel-2 sm:w-[250px]")}>
        <TeamLogo team={team} size={24} />
        <span className="min-w-0 flex-1 truncate text-left"><span className="max-[374px]:hidden">{team?.name}</span><span className="min-[375px]:hidden">{team?.name.split(" ").pop()}</span></span>
        <IChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
      </button>
      {open && (
        <div role="group" aria-label="Teams" className="absolute left-0 top-full z-30 mt-1.5 max-h-96 w-[250px] overflow-y-auto rounded-xl border border-line-2 bg-panel p-1 shadow-xl">
          {TEAMS.map((t) => (
            <button key={t.abbr} type="button" aria-pressed={team?.abbr === t.abbr} onClick={() => { onPick(t.abbr); setOpen(false); button.current?.focus(); }}
              className={cx("flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] font-semibold", team?.abbr === t.abbr ? "bg-panel-2 text-accent" : "text-fg hover:bg-panel-2")}>
              <TeamLogo team={t} size={24} />{t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

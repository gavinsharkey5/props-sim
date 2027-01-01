"use client";
import { useEffect, useState } from "react";
import { useAccess } from "@/store/access";
import { useApp } from "@/store/app";
import { refreshGame, useData } from "@/store/data";
import type { SlateBase } from "@/lib/data/provider";
import type { Team } from "@/lib/types";
import { favorite } from "@/lib/gameLine";
import { isLive, pulledTime } from "@/lib/oddsAge";
import { TeamMark, cx, fmtDay, fmtTime } from "./ui";

/** A team's logo. The favorite's has the spread in a small badge just under it. */
function Side({ team, spread }: { team?: Team; spread?: string }) {
  return (
    <span className="relative flex">
      <TeamMark team={team} size={32} />
      {spread && <span title="Spread" className="absolute left-1/2 top-[30px] -translate-x-1/2 whitespace-nowrap rounded-full bg-fg px-1.5 text-[9.5px] font-bold leading-[13px] tabular-nums text-bg">{spread}</span>}
    </span>
  );
}

/** A soft glow in each team's color, away on the left. */
const glow = (away?: Team, home?: Team) => [away, home].map((t, i) => `radial-gradient(circle at ${i * 100}% 20%, color-mix(in srgb, ${t?.color ?? "transparent"} 40%, transparent), transparent 55%)`).join(", ");

/** `phoneStatus`: on phones, when the odds were pulled goes in the first day's box, in place of the live badge.
 * `toRail`: run past the page column to the side panel's edge, so games slide under it. Needs a gap-5 before the panel. */
export default function GameStrip({ slate, bare, toRail, phoneStatus }: { slate: SlateBase; bare?: boolean; phoneStatus?: boolean; toRail?: boolean }) {
  const { selectedGames, toggleGame, set } = useApp();
  const gameAt = useData((s) => s.odds[slate.sport]?.gameAt);
  const live = useData((s) => s.odds[slate.sport]?.meta?.provider === "oddsapi");
  const pulled = useData((s) => s.odds[slate.sport]?.updatedAt);
  const pullError = useData((s) => s.odds[slate.sport]?.meta?.error);
  const canRefresh = useAccess((s) => s.canRefresh); // others see how old the odds are, without the button
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const onRefresh = async (id: string) => {
    if (busy) return;
    setBusy(id);
    const err = await refreshGame(slate.sport, id);
    setBusy(null);
    setMsg((m) => ({ ...m, [id]: err ?? "" }));
    if (err) setTimeout(() => setMsg((m) => ({ ...m, [id]: "" })), 6000);
  };
  const age = (id: string) => {
    const at = gameAt?.[id];
    if (!at) return null;
    const m = Math.floor((Date.now() - at) / 60000);
    return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`;
  };
  // drop picks for games that are no longer on the slate (e.g. yesterday's), or they would hide every prop
  useEffect(() => {
    const ids = new Set(slate.games.map((g) => g.id));
    const keep = selectedGames.filter((id) => ids.has(id));
    if (keep.length !== selectedGames.length) set({ selectedGames: keep });
  }, [slate.games, selectedGames, set]);
  const byDay: { day: string; games: typeof slate.games }[] = [];
  for (const g of [...slate.games].sort((a, b) => a.start.localeCompare(b.start))) {
    const d = fmtDay(g.start);
    let grp = byDay.find((x) => x.day === d);
    if (!grp) byDay.push((grp = { day: d, games: [] }));
    grp.games.push(g);
  }
  if (!slate.games.length)
    return <div className={cx("flex items-center text-[13px] text-muted", !bare && "px-1")}>No games found for this slate.{canRefresh && " Press Refresh at the top to pull again."}</div>;
  return (
    <div className={cx("no-scrollbar flex items-stretch gap-4 overflow-x-auto", !bare && "-mx-3 px-3 sm:-mx-5 sm:px-5", toRail && "-mr-5 pr-5")}>
      {byDay.map((grp, gi) => (
        // each day is its own group: a divider and space before the next day's label
        <div key={grp.day} className={cx("flex shrink-0 items-stretch gap-2", gi > 0 && "border-l border-line pl-4")}>
          <button
            onClick={() => {
              const ids = grp.games.map((g) => g.id);
              const all = ids.every((id) => selectedGames.includes(id));
              set({ selectedGames: all ? selectedGames.filter((x) => !ids.includes(x)) : Array.from(new Set([...selectedGames, ...ids])) });
            }}
            className="flex min-w-[88px] shrink-0 flex-col items-center justify-center rounded-xl border border-line bg-panel-2 px-3 text-center"
          >
            <span className="text-xs font-semibold">{grp.day}</span>
            <span className="text-[10px] text-muted">{grp.games.length} {grp.games.length === 1 ? "Game" : "Games"}</span>
            {phoneStatus && gi === 0 && pulled && (
              <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-[10px] tabular-nums text-muted sm:hidden" title={pullError || undefined}>
                <span className={cx("h-1.5 w-1.5 rounded-full", !live ? "bg-warn" : pullError ? "bg-neg" : isLive(pulled, Date.now()) ? "live-dot bg-pos" : "bg-dim")} />
                {live ? <><span className="sr-only">{isLive(pulled, Date.now()) ? "Live odds, prices as of " : "Odds updated "}</span>{pulledTime(pulled, Date.now())}</> : "Sample"}
              </span>
            )}
          </button>
          {grp.games.map((g) => {
            const a = slate.teams[g.awayId], h = slate.teams[g.homeId];
            const on = selectedGames.includes(g.id);
            const fav = favorite(g);
            return (
              <button
                key={g.id}
                onClick={() => toggleGame(g.id)}
                style={{ backgroundImage: glow(a, h) }}
                className={cx("flex shrink-0 flex-col gap-1 rounded-xl border px-3 py-2 text-left text-xs transition", on ? "border-fg bg-panel-2 ring-1 ring-inset ring-fg" : "border-line bg-panel hover:border-line-2")}
              >
                {/* NBA totals are a digit longer (225.5), so its cards are wider to keep space beside the logos */}
                <span className={cx("flex items-center justify-between self-stretch px-1 pb-3", slate.sport === "NBA" ? "min-w-[148px]" : "min-w-[124px]")}>
                  <Side team={a} spread={fav?.side === "away" ? fav.text : undefined} />
                  {g.total > 0 ? (
                    <span title="Over/under: total points" className="flex flex-col items-center whitespace-nowrap leading-none">
                      <span className="text-[15px] font-semibold tabular-nums">{g.total}</span>
                      <span className="mt-1 text-[9.5px] text-muted">{fav && !fav.side && "PK · "}O/U</span>
                    </span>
                  ) : <span className="text-dim">@</span>}
                  <Side team={h} spread={fav?.side === "home" ? fav.text : undefined} />
                </span>
                <span className="flex items-center justify-between gap-3 self-stretch whitespace-nowrap text-[10px] leading-[13px] text-muted">
                  {live && !canRefresh && <span className="tabular-nums" title="When this game's odds were pulled">{age(g.id) ?? ""}</span>}
                  {live && canRefresh && (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(ev) => { ev.stopPropagation(); void onRefresh(g.id); }}
                      onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ev.stopPropagation(); void onRefresh(g.id); } }}
                      title={msg[g.id] || `Odds pulled ${age(g.id) ?? "—"}. Click to re-pull this game now (uses credits; once per 2 min).`}
                      className={cx("flex items-center gap-1 -ml-1 rounded px-1 tabular-nums hover:bg-panel-2 hover:text-fg", msg[g.id] && "text-neg")}
                    >
                      <span className={cx("inline-block", busy === g.id && "animate-spin")}>↻</span>
                      {busy === g.id ? "…" : msg[g.id] ? "wait" : age(g.id) ?? ""}
                    </span>
                  )}
                  <span className="ml-auto">{fmtTime(g.start)}</span>
                </span>
              </button>
            );
          })}
        </div>
      ))}
      {selectedGames.length > 0 && (
        <button onClick={() => set({ selectedGames: [] })} className="shrink-0 rounded-xl px-3 text-xs text-muted hover:text-fg">Clear</button>
      )}
    </div>
  );
}

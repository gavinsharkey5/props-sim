"use client";
import { useEffect } from "react";
import { useApp } from "@/store/app";
import type { SlateBase } from "@/lib/data/provider";
import { TeamLogo, cx, fmtDay, fmtTime } from "./ui";

export default function GameStrip({ slate, bare }: { slate: SlateBase; bare?: boolean }) {
  const { selectedGames, toggleGame, set } = useApp();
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
    return <div className={cx("flex items-center text-[13px] text-muted", !bare && "px-1")}>No games found for this slate. Press Refresh to pull again.</div>;
  return (
    <div className={cx("no-scrollbar flex items-stretch gap-2 overflow-x-auto", !bare && "-mx-3 px-3 sm:-mx-5 sm:px-5")}>
      {byDay.map((grp) => (
        <div key={grp.day} className="flex items-stretch gap-2">
          <button
            onClick={() => {
              const ids = grp.games.map((g) => g.id);
              const all = ids.every((id) => selectedGames.includes(id));
              set({ selectedGames: all ? selectedGames.filter((x) => !ids.includes(x)) : Array.from(new Set([...selectedGames, ...ids])) });
            }}
            className="flex shrink-0 flex-col justify-center rounded-xl border border-line bg-panel-2 px-3 text-left"
          >
            <span className="text-xs font-semibold">{grp.day}</span>
            <span className="text-[10px] text-muted">{grp.games.length} Games</span>
          </button>
          {grp.games.map((g) => {
            const a = slate.teams[g.awayId], h = slate.teams[g.homeId];
            const on = selectedGames.includes(g.id);
            return (
              <button
                key={g.id}
                onClick={() => toggleGame(g.id)}
                className={cx("flex shrink-0 flex-col gap-1 rounded-xl border px-3 py-2 text-left text-xs transition", on ? "border-pos/60 bg-pos/10" : "border-line bg-panel hover:border-line-2")}
              >
                <div className="flex items-center gap-1.5">
                  <TeamLogo team={a} size={18} /><span className="font-semibold">{a.abbr}</span>
                  <span className="text-dim">@</span>
                  <TeamLogo team={h} size={18} /><span className="font-semibold">{h.abbr}</span>
                </div>
                <span className="text-[10px] text-muted">{fmtTime(g.start)}</span>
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

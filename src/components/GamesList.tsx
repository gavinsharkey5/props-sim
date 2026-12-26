"use client";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { TeamLogo, cx, fmtDay, fmtTime } from "./ui";

function fmtSpread(s: number) {
  return s === 0 ? "PK" : s > 0 ? `+${s}` : `${s}`;
}

/** Today's games; click to filter the props to those games. */
export default function GamesList({ className }: { className?: string }) {
  const { sport, selectedGames, toggleGame } = useApp();
  const { slate } = useSportData(sport);
  return (
          <div className={cx("space-y-1 px-2 pb-2", className)}>
            {slate?.games.map((g) => {
              const h = slate.teams[g.homeId], a = slate.teams[g.awayId];
              const on = selectedGames.includes(g.id);
              return (
                <button
                  key={g.id}
                  onClick={() => toggleGame(g.id)}
                  className={cx("w-full rounded-lg border px-2.5 py-2 text-left text-xs", on ? "border-pos/50 bg-pos/10" : "border-transparent hover:bg-panel-2")}
                >
                  <div className="mb-1 flex justify-between text-[10px] text-dim">
                    <span>{fmtDay(g.start)} · {fmtTime(g.start)}</span>
                    <span>O/U {g.total}</span>
                  </div>
                  {[a, h].map((t, i) => (
                    <div key={t.id} className="flex items-center gap-2 py-0.5">
                      <TeamLogo team={t} size={16} />
                      <span className="font-medium">{t.abbr}</span>
                      <span className="text-dim">{t.record}</span>
                      <span className="ml-auto text-muted">{i === 1 ? fmtSpread(g.spread) : fmtSpread(-g.spread)}</span>
                    </div>
                  ))}
                </button>
              );
            })}
          </div>
  );
}

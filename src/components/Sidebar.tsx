"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { SPORTS } from "@/lib/types";
import { TeamLogo, cx, fmtTime, fmtDay } from "./ui";
import { IBolt, IProps, IMarkets, IStar, ICollapse, IFlask, ISettings } from "./icons";

export default function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const { sport, setSport, set, watchlist } = useApp();
  const edgeFloor = useApp((s) => s.edgePrefs.threshold);

  const nav = [
    { href: "/", label: "Props", icon: <IProps /> },
    { href: "/edges", label: `Edges ${edgeFloor}%+`, icon: <IBolt /> },
    { href: "/markets", label: "Markets", icon: <IMarkets /> },
    { href: "/watchlist", label: "Watchlist", icon: <IStar />, count: watchlist.length },
    { href: "/projections", label: "Projections", icon: <IFlask /> },
    { href: "/settings", label: "Settings", icon: <ISettings /> },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <Link href="/" onClick={onNavigate} className="flex h-14 items-center gap-2 border-b border-line px-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-pos text-sm font-black text-on-accent">B</span>
        {!collapsed && <span className="text-lg font-bold tracking-tight">BetProps<span className="text-pos">Right</span></span>}
      </Link>
      <nav className="space-y-0.5 p-2">
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm", path === n.href ? "bg-panel-2 text-fg" : "text-muted hover:bg-panel-2 hover:text-fg")}
          >
            {n.icon}
            {!collapsed && <span className="flex-1">{n.label}</span>}
            {!collapsed && n.count ? <span className="rounded bg-line px-1.5 text-[10px]">{n.count}</span> : null}
          </Link>
        ))}
      </nav>
      <div className="px-4 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-dim">{collapsed ? "Lg" : "Leagues"}</div>
      <div className="space-y-0.5 px-2">
        {SPORTS.map((s) => (
          <button
            key={s}
            onClick={() => { setSport(s); if (path.startsWith("/player")) router.push("/"); onNavigate?.(); }}
            className={cx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm", sport === s ? "bg-pos/15 text-pos" : "text-muted hover:bg-panel-2 hover:text-fg")}
          >
            <span className="w-7 text-xs font-bold">{s}</span>
            {!collapsed && <span>{s === "CFB" ? "College Football" : s === "NFL" ? "Football" : "Basketball"}</span>}
          </button>
        ))}
      </div>
      {!collapsed && (
        <>
          <div className="px-4 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wider text-dim">Games</div>
          <GamesList />
        </>
      )}
      {collapsed && <div className="flex-1" />}
      <button onClick={() => set({ sidebarCollapsed: !collapsed })} className="hidden items-center gap-3 border-t border-line px-5 py-3 text-xs text-muted hover:text-fg lg:flex">
        <ICollapse className={cx("h-4 w-4", collapsed && "rotate-180")} />
        {!collapsed && "Collapse"}
      </button>
    </div>
  );
}

function fmtSpread(s: number) {
  return s === 0 ? "PK" : s > 0 ? `+${s}` : `${s}`;
}

/** Today's games; click to filter the props to those games. */
export function GamesList({ className }: { className?: string }) {
  const { sport, selectedGames, toggleGame } = useApp();
  const { slate } = useSportData(sport);
  return (
          <div className={cx("min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2", className)}>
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

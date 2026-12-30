"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { marketsFor } from "@/lib/markets";
import { Headshot, TeamLogo, TeamMark, cx } from "./ui";
import { ISearch } from "./icons";

/** Header search: players open their page; teams and markets open the Odds Grid filtered to them. */
export default function SearchBox({ className }: { className?: string }) {
  const router = useRouter();
  const { sport, setFilters, setGrid } = useApp();
  const { slate } = useSportData(sport);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!slate || s.length < 2) return null;
    const players = Object.values(slate.players).filter((p) => p.name.toLowerCase().includes(s)).slice(0, 8);
    const teams = Object.values(slate.teams).filter((t) => t.name.toLowerCase().includes(s) || t.abbr.toLowerCase() === s).slice(0, 4);
    const markets = marketsFor(sport).filter((m) => m.label.toLowerCase().includes(s)).slice(0, 4);
    return { players, teams, markets };
  }, [q, slate, sport]);

  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };

  return (
      <div className={cx("relative max-w-xl flex-1", className)}>
        <ISearch className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-dim sm:left-3 sm:h-4 sm:w-4" />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search players, teams, props…"
          className="h-10 w-full rounded-lg border border-line bg-panel pl-10 pr-3 text-[15px] outline-none sm:h-8 sm:pl-9 sm:text-[13px] placeholder:text-dim focus:border-line-2"
        />
        {open && results && (
          <div className="absolute left-0 right-0 top-11 z-50 max-h-96 sm:top-9 overflow-y-auto rounded-xl border border-line bg-panel p-1 shadow-2xl">
            {results.players.map((p) => (
              <button key={p.id} onMouseDown={() => go(`/player/${p.id}`)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2">
                <Headshot name={p.name} color={slate!.teams[p.teamId].color} size={28} />
                <span className="flex-1">{p.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted">{p.pos}<TeamMark team={slate!.teams[p.teamId]} size={18} /></span>
              </button>
            ))}
            {results.teams.map((t) => (
              <button key={t.id} onMouseDown={() => { setFilters({ team: t.id }); go("/odds"); }} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2">
                <TeamLogo team={t} size={24} /> <span className="flex-1">{t.name}</span><span className="text-xs text-muted">Team</span>
              </button>
            ))}
            {results.markets.map((m) => (
              <button key={m.key} onMouseDown={() => { setGrid({ betTypes: [m.key] }); go("/odds"); }} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2">
                <span className="w-6 text-center text-[10px] font-bold text-pos">{m.short}</span><span className="flex-1">{m.label}</span><span className="text-xs text-muted">Market</span>
              </button>
            ))}
            {!results.players.length && !results.teams.length && !results.markets.length && <div className="px-3 py-2 text-sm text-muted">No results</div>}
          </div>
        )}
      </div>
  );
}

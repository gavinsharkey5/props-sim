"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { useNews, useNewsPolling, type NewsItem } from "@/store/news";
import { injuryBadge } from "@/lib/injury";
import { GameMark, cx } from "./ui";

const NONE: NewsItem[] = [];
const SPEED = 40; // px per second
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

/** The team's logo, or its abbreviation when there is no logo to show. */
function Logo({ src, team }: { src?: string; team: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <span className="text-[11px] text-dim">{team}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={team} width={16} height={16} className="h-4 w-4 shrink-0 object-contain" onError={() => setBad(true)} />;
}

/**
 * The one injury bar: name, team, status and the injury, scrolling left. Hover to pause and read the full note; click for a news article about it.
 * QB / RB / WR / TE only: league-wide, or just the selected games' teams. Hover to pause and scroll it yourself.
 */
export default function NewsTicker() {
  const sport = useApp((s) => s.sport);
  const hidden = useApp((s) => !!s.settings.hideNews);
  useNewsPolling(sport); // keeps running with the bar hidden: the injury tags use it too
  const all = useNews((s) => s.items[sport]) ?? NONE;
  const selected = useApp((s) => s.selectedGames);
  const slate = useData((s) => s.slates[sport]);
  const games = (slate?.games ?? []).filter((g) => selected.includes(g.id));
  const teams = new Set(games.flatMap((g) => [slate!.teams[g.homeId]?.abbr, slate!.teams[g.awayId]?.abbr]));
  const label = games.length === 1 ? <GameMark away={slate!.teams[games[0].awayId]} home={slate!.teams[games[0].homeId]} /> : games.length ? `${games.length} games` : "";
  const items = all.filter((n) => n.skill !== false && (!games.length || teams.has(n.team))); // QB / RB / WR / TE only

  // Scrolls itself left; hover pauses it so you can scroll at your own pace (trackpad swipe or mouse wheel).
  const box = useRef<HTMLDivElement>(null);
  const hover = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Each player shows once: scroll to the end, rest, jump back to the newest, rest, go again.
    let raf = 0, last = performance.now(), pos = el.scrollLeft, rest = 0;
    const tick = (t: number) => {
      const end = el.scrollWidth - el.clientWidth, dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (hover.current || reduce || end <= 0) pos = el.scrollLeft;
      else if (rest > 0) rest -= dt;
      else if (pos >= end) { pos = 0; el.scrollLeft = 0; rest = 1.5; }
      else {
        pos = Math.min(end, pos + SPEED * dt);
        el.scrollLeft = pos;
        if (pos >= end) rest = 2.5;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // a mouse wheel (up / down) scrolls the bar sideways while you're over it
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { cancelAnimationFrame(raf); el.removeEventListener("wheel", onWheel); };
  }, [items.length]);
  if (hidden || (!items.length && !games.length)) return null;

  const row = items.map((n) => {
    const [badge, cls] = injuryBadge(n.status);
    return (
      <a key={n.id} href={n.espnId ? `/api/news/${sport}/article?player=${n.espnId}` : undefined} target="_blank" rel="noopener noreferrer"
        title={`${n.name} (${n.pos}, ${n.team})${n.starter ? " · Starter" : ""} · ${n.status}\n\n${n.text}${n.long ? `\n\n${n.long}` : ""}${n.espnId ? "\n\nClick for the article" : ""}`}
        className="flex shrink-0 items-center gap-1.5 whitespace-nowrap pr-8 text-[12px] hover:text-strong">
        <Logo src={n.logo} team={n.team} />
        <span className={n.skill === false ? "font-normal text-muted" : "font-bold text-strong"}>{n.name}</span>
        {n.starter && <span role="img" aria-label="Starter" className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-fuchsia-600 text-[9px] font-extrabold leading-none text-white">S</span>}
        {games.length > 0 && <span className={cx("text-[11px]", n.skill === false ? "text-dim" : "font-bold text-fg")}>{n.pos}</span>}
        {badge && <span className={cx("rounded px-1.5 py-px text-[10px] tracking-wide", n.skill === false ? "font-semibold opacity-70" : "font-extrabold", cls)}>{badge}</span>}
        <span className="text-muted">{n.injury ?? "status update"}{n.back && /Out|Reserve|Doubtful|Suspension/.test(n.status) && <span className="text-dim"> · back ~{n.back}</span>}</span>
        <span className="text-dim">· {ago(n.date)}</span>
      </a>
    );
  });
  return (
    <div className="-mx-3 -mt-4 mb-3 flex h-9 items-center gap-6 border-b border-line bg-panel/60 px-3 sm:-mx-5 sm:px-5">
      <span className="shrink-0 text-[12px] font-bold uppercase tracking-wider text-warn">Injuries{label && <span className="ml-2 normal-case tracking-normal text-fg">· {label}</span>}</span>
      {!items.length ? <span className="text-[12px] text-muted">No injury news in the last 4 days.</span> :
      <div ref={box} onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}
        className="news-ticker no-scrollbar relative min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="news-track flex w-max">
          {row}
        </div>
      </div>}
    </div>
  );
}

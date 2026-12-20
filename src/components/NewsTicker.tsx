"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { useData } from "@/store/data";
import { cx } from "./ui";

interface NewsItem {
  id: string; name: string; pos: string; team: string; status: string; text: string; long?: string; date: string;
  headshot?: string; espnId?: string; injury?: string; back?: string; logo?: string; skill?: boolean; prop?: boolean;
}

const STATUS: Record<string, [string, string]> = {
  Out: ["OUT", "bg-neg/20 text-down"], "Injured Reserve": ["IR", "bg-neg/20 text-down"], Suspension: ["SUSP", "bg-neg/20 text-down"],
  Doubtful: ["DOUBT", "bg-orange-500/20 text-orange-300"], Questionable: ["Q", "bg-warn/20 text-warn"],
  Probable: ["PROB", "bg-pos/15 text-up"], "Day-To-Day": ["DAY", "bg-sky-500/15 text-sky-300"], Active: ["", ""],
};
const SPEED = 40; // px per second
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

function Logo({ src }: { src?: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={16} height={16} className="h-4 w-4 shrink-0 object-contain" onError={() => setBad(true)} />;
}

/**
 * The one injury bar: name, team, status and the injury, scrolling left. Hover to pause and read the full note.
 * QB / RB / WR / TE only: league-wide, or just the selected games' teams. Hover to pause and scroll it yourself.
 */
export default function NewsTicker() {
  const sport = useApp((s) => s.sport);
  const hidden = useApp((s) => !!s.settings.hideNews);
  const [all, setItems] = useState<NewsItem[]>([]);
  const selected = useApp((s) => s.selectedGames);
  const slate = useData((s) => s.slates[sport]);
  const games = (slate?.games ?? []).filter((g) => selected.includes(g.id));
  const teams = new Set(games.flatMap((g) => [slate!.teams[g.homeId]?.abbr, slate!.teams[g.awayId]?.abbr]));
  const label = games.length === 1 ? `${slate!.teams[games[0].awayId]?.abbr} @ ${slate!.teams[games[0].homeId]?.abbr}` : games.length ? `${games.length} games` : "";
  const items = all.filter((n) => n.skill !== false && (!games.length || teams.has(n.team))); // QB / RB / WR / TE only

  // Scrolls itself left; hover pauses it so you can scroll at your own pace (trackpad swipe or mouse wheel).
  const box = useRef<HTMLDivElement>(null);
  const hover = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, last = performance.now(), pos = el.scrollLeft;
    const tick = (t: number) => {
      const half = el.scrollWidth / 2, dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (!hover.current && !reduce) {
        pos += SPEED * dt;
        if (pos >= half) pos -= half;
        el.scrollLeft = pos;
      } else pos = el.scrollLeft;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // the list is shown twice back to back, so scrolling either way wraps around seamlessly
    const onScroll = () => {
      const half = el.scrollWidth / 2;
      if (half <= el.clientWidth) return;
      if (el.scrollLeft >= half) el.scrollLeft -= half;
      else if (el.scrollLeft <= 0 && hover.current) el.scrollLeft += half;
    };
    // a mouse wheel (up / down) scrolls the bar sideways while you're over it
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { cancelAnimationFrame(raf); el.removeEventListener("scroll", onScroll); el.removeEventListener("wheel", onWheel); };
  }, [items.length]);
  useEffect(() => {
    if (hidden) return;
    let live = true;
    const load = () => fetch(`/api/news/${sport}`).then((r) => r.json()).then((d) => live && setItems(d.items ?? [])).catch(() => {});
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => { live = false; clearInterval(t); };
  }, [sport, hidden]);
  if (hidden || (!items.length && !games.length)) return null;

  const row = (dup: boolean) => items.map((n) => {
    const [badge, cls] = STATUS[n.status] ?? [n.status.slice(0, 4).toUpperCase(), "bg-line text-muted"];
    return (
      <Link key={(dup ? "b" : "a") + n.id} href={n.espnId ? `/player/${sport}-${n.espnId}` : "#"} aria-hidden={dup || undefined} tabIndex={dup ? -1 : undefined}
        title={`${n.name} (${n.pos}, ${n.team}) · ${n.status}\n\n${n.text}${n.long ? `\n\n${n.long}` : ""}`}
        className="flex shrink-0 items-center gap-1.5 whitespace-nowrap pr-8 text-[12px] hover:text-strong">
        <Logo src={n.logo} />
        <span className={n.skill === false ? "font-normal text-muted" : "font-bold text-strong"}>{n.name}</span>
        {games.length > 0 && <span className={cx("text-[11px]", n.skill === false ? "text-dim" : "font-bold text-fg")}>{n.pos}</span>}
        <span className="text-[11px] text-dim">{n.team}</span>
        {badge && <span className={cx("rounded px-1.5 py-px text-[10px] tracking-wide", n.skill === false ? "font-semibold opacity-70" : "font-extrabold", cls)}>{badge}</span>}
        <span className="text-muted">{n.injury ?? "status update"}{n.back && /Out|Reserve|Doubtful|Suspension/.test(n.status) && <span className="text-dim"> · back ~{n.back}</span>}</span>
        <span className="text-dim">· {ago(n.date)}</span>
      </Link>
    );
  });
  return (
    <div className="-mx-3 -mt-3 mb-3 flex h-9 items-center gap-6 border-b border-line bg-panel/60 px-3 sm:-mx-5 sm:px-5">
      <span className="shrink-0 text-[12px] font-bold uppercase tracking-wider text-warn">Injuries{label && <span className="ml-2 normal-case tracking-normal text-fg">· {label}</span>}</span>
      {!items.length ? <span className="text-[12px] text-muted">No injury updates for {label} in the last 4 days.</span> :
      <div ref={box} onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}
        className="news-ticker relative min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="news-track flex w-max">
          {row(false)}{row(true)}
        </div>
      </div>}
    </div>
  );
}

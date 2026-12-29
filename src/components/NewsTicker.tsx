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
 * Each player shows once: slide to the end, rest, jump back to the newest, rest, go again.
 * While you hold it (hover, touch, keyboard) the slide becomes an ordinary scroll position, so scrolling works as usual; letting go picks up from there.
 */
function slide(el: HTMLElement, row: HTMLElement) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let anim: Animation | null = null, from = 0, end = 0, delay = 0;
  let rest = 0; // the pause at the end. Not an endDelay on the animation: Chrome then runs it on the page's own thread, and it stutters again
  let timer = 0, wait = 0; // timer: set while waiting to start again after you let go
  const room = () => Math.max(0, row.offsetWidth - el.clientWidth);
  const place = () => {
    if (!anim) return el.scrollLeft;
    const gone = Math.max(0, Number(anim.currentTime ?? 0) - delay) / 1000;
    return Math.min(end, from + gone * SPEED) + el.scrollLeft;
  };
  const clear = () => { clearTimeout(rest); anim?.cancel(); anim = null; };
  const run = (at: number, restFirst = 0) => {
    clear();
    end = room();
    if (reduce || end <= 0) return;
    from = Math.min(at, end);
    delay = restFirst;
    el.scrollLeft = 0;
    anim = row.animate([{ transform: `translateX(${-from}px)` }, { transform: `translateX(${-end}px)` }],
      { duration: ((end - from) / SPEED) * 1000, delay, fill: "both" });
    anim.onfinish = () => { rest = window.setTimeout(() => run(0, 1500), 2500); };
  };
  const hold = () => {
    clearTimeout(timer);
    timer = 0;
    if (!anim) return;
    const at = place();
    clear();
    el.scrollLeft = at;
  };
  const release = (ms: number) => {
    clearTimeout(timer);
    wait = ms;
    timer = window.setTimeout(() => { timer = 0; run(el.scrollLeft); }, ms);
  };

  const enter = (e: PointerEvent) => { if (e.pointerType !== "touch") hold(); };
  const leave = (e: PointerEvent) => { if (e.pointerType !== "touch") release(100); };
  const lift = () => release(1500);
  const focus = (e: FocusEvent) => { if ((e.target as Element).matches(":focus-visible")) hold(); };
  const blur = () => { if (!anim && !el.matches(":hover")) release(100); };
  // a mouse wheel (up / down) scrolls the bar sideways while you're over it
  const wheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    hold();
    el.scrollLeft += e.deltaY;
  };
  const scroll = () => {
    if (timer) release(wait); // still coasting after you let go
    else if (anim && el.scrollLeft > 0) { hold(); release(1500); } // scrolled by something else, such as find on page
  };
  // new players or a new window size: carry on from the same spot with the new length
  const size = new ResizeObserver(() => { if (anim ? room() !== end : !timer && !el.matches(":hover") && !el.contains(document.activeElement)) run(place()); });

  run(el.scrollLeft);
  size.observe(el);
  size.observe(row);
  const stop = new AbortController(), on = { signal: stop.signal, passive: true };
  el.addEventListener("pointerenter", enter, on);
  el.addEventListener("pointerleave", leave, on);
  el.addEventListener("touchstart", hold, on);
  el.addEventListener("touchend", lift, on);
  el.addEventListener("touchcancel", lift, on);
  el.addEventListener("focusin", focus, on);
  el.addEventListener("focusout", blur, on);
  el.addEventListener("scroll", scroll, on);
  el.addEventListener("wheel", wheel, { signal: stop.signal, passive: false });
  return () => { stop.abort(); size.disconnect(); clearTimeout(timer); clear(); };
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

  // Slides itself left; hover or touch pauses it so you can scroll at your own pace (trackpad, mouse wheel or finger).
  // The slide is a browser animation, not a script moving it each frame, so it stays smooth while the page is busy.
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const shown = !hidden && items.length > 0;
  useEffect(() => {
    const el = box.current, row = track.current;
    if (!shown || !el || !row) return;
    return slide(el, row);
  }, [shown]);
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
      <div ref={box}
        className="news-ticker no-scrollbar relative min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div ref={track} className="news-track flex w-max">
          {row}
        </div>
      </div>}
    </div>
  );
}

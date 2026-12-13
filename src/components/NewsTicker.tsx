"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app";
import { Headshot, cx } from "./ui";

interface NewsItem { id: string; name: string; pos: string; team: string; status: string; text: string; long?: string; date: string; headshot?: string; espnId?: string }

const STATUS: Record<string, [string, string]> = {
  Out: ["OUT", "bg-neg/20 text-neg"], "Injured Reserve": ["IR", "bg-neg/20 text-neg"], Doubtful: ["D", "bg-orange-500/20 text-orange-400"],
  Questionable: ["Q", "bg-warn/20 text-warn"], Active: ["", ""],
};
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
/** Shorten long notes but keep the "(source)" at the end. */
const trim = (s: string, n = 130) => {
  const m = s.match(/^(.*?)(\s\([^()]+\))?$/)!;
  const body = m[1], src = m[2] ?? "";
  return (body.length > n ? body.slice(0, n).replace(/\s+\S*$/, "") + "…" : body) + src;
};

/** Scrolling injury / status news bar (ESPN), for the selected sport. Hover to pause. */
export default function NewsTicker() {
  const sport = useApp((s) => s.sport);
  const hidden = useApp((s) => !!s.settings.hideNews);
  const [items, setItems] = useState<NewsItem[]>([]);
  useEffect(() => {
    if (hidden) return;
    let live = true;
    const load = () => fetch(`/api/news/${sport}`).then((r) => r.json()).then((d) => live && setItems(d.items ?? [])).catch(() => {});
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => { live = false; clearInterval(t); };
  }, [sport, hidden]);
  if (hidden || !items.length) return null;

  const row = (dup: boolean) => items.map((n) => {
    const [badge, cls] = STATUS[n.status] ?? [n.status.slice(0, 3).toUpperCase(), "bg-line text-muted"];
    return (
      <Link key={(dup ? "b" : "a") + n.id} href={n.espnId ? `/player/${sport}-${n.espnId}` : "#"} aria-hidden={dup || undefined} tabIndex={dup ? -1 : undefined}
        title={`${n.name} (${n.pos}, ${n.team}) · ${n.status}\n\n${n.text}${n.long ? `\n\n${n.long}` : ""}`}
        className="flex shrink-0 items-center gap-2 px-5 text-[13px] text-fg hover:text-strong">
        <Headshot name={n.name} size={22} src={n.headshot} />
        <span className="font-semibold text-strong">{n.name}</span>
        {badge && <span className={cx("rounded px-1.5 text-[10px] font-bold leading-4", cls)}>{badge}</span>}
        <span className="text-muted">{trim(n.text)}</span>
        <span className="text-[11px] text-dim">{ago(n.date)}</span>
      </Link>
    );
  });
  return (
    <div className="news-ticker group relative -mx-3 -mt-3 mb-3 overflow-hidden border-y border-line bg-panel/60 py-1.5 sm:-mx-5">
      <div className="news-track flex w-max" style={{ animationDuration: `${Math.max(60, items.length * 9)}s` }}>
        {row(false)}{row(true)}
      </div>
    </div>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app";
import { cx } from "./ui";

interface NewsItem {
  id: string; name: string; pos: string; team: string; status: string; text: string; long?: string; date: string;
  headshot?: string; espnId?: string; injury?: string; back?: string; logo?: string;
}

const STATUS: Record<string, [string, string]> = {
  Out: ["OUT", "bg-neg/20 text-down"], "Injured Reserve": ["IR", "bg-neg/20 text-down"], Suspension: ["SUSP", "bg-neg/20 text-down"],
  Doubtful: ["DOUBT", "bg-orange-500/20 text-orange-300"], Questionable: ["Q", "bg-warn/20 text-warn"],
  Probable: ["PROB", "bg-pos/15 text-up"], "Day-To-Day": ["DAY", "bg-sky-500/15 text-sky-300"], Active: ["", ""],
};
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

/** The one injury bar: name, team, status and the injury, scrolling left. Hover to pause and read the full note. */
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
    const [badge, cls] = STATUS[n.status] ?? [n.status.slice(0, 4).toUpperCase(), "bg-line text-muted"];
    return (
      <Link key={(dup ? "b" : "a") + n.id} href={n.espnId ? `/player/${sport}-${n.espnId}` : "#"} aria-hidden={dup || undefined} tabIndex={dup ? -1 : undefined}
        title={`${n.name} (${n.pos}, ${n.team}) · ${n.status}\n\n${n.text}${n.long ? `\n\n${n.long}` : ""}`}
        className="flex shrink-0 items-center gap-1.5 whitespace-nowrap pr-8 text-[12px] hover:text-strong">
        <Logo src={n.logo} />
        <span className="font-semibold text-fg">{n.name}</span>
        <span className="text-[11px] text-dim">{n.team}</span>
        {badge && <span className={cx("rounded px-1.5 py-px text-[10px] font-bold tracking-wide", cls)}>{badge}</span>}
        <span className="text-muted">{n.injury ?? "status update"}{n.back && /Out|Reserve|Doubtful|Suspension/.test(n.status) && <span className="text-dim"> · back ~{n.back}</span>}</span>
        <span className="text-dim">· {ago(n.date)}</span>
      </Link>
    );
  });
  return (
    <div className="-mx-3 -mt-3 mb-3 flex h-9 items-center gap-6 border-b border-line bg-panel/60 px-3 sm:-mx-5 sm:px-5">
      <span className="shrink-0 text-[12px] font-bold uppercase tracking-wider text-warn">Injuries</span>
      <div className="news-ticker relative min-w-0 flex-1 overflow-hidden">
        <div className="news-track flex w-max" style={{ animationDuration: `${Math.max(60, items.length * 6)}s` }}>
          {row(false)}{row(true)}
        </div>
      </div>
    </div>
  );
}

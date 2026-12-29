"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { paperNews, seenNow, type PaperNews, type PaperSeen } from "@/lib/paper/news";
import type { PaperBet } from "@/lib/paper/types";
import { PAPER_RAN } from "@/lib/archive/client";
import { teamByAbbr } from "@/lib/teams";
import { TeamMark, cx } from "./ui";
import { IX } from "./icons";

const KEY = "propsim-paper-seen";
const EVERY = 2 * 60 * 1000;
const read = (): PaperSeen | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
const write = (s: PaperSeen) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ } };
const money = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}$${Math.abs(x).toFixed(2)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** A team's logo, or its abbreviation when we have no logo for it. */
function Mark({ sport, abbr }: { sport: string; abbr: string }) {
  const team = teamByAbbr(sport, abbr);
  return team ? <TeamMark team={team} size={20} /> : <>{abbr}</>;
}

/**
 * Pop-up in the corner when a Paper Trades run logged bets or settled some, whoever started the run (the site's
 * schedule, an upload here, or one from another device). It stays, and adds up, until you open or close it.
 * After an upload in this browser it also says when the run found nothing to bet.
 */
export default function PaperPopup() {
  const [news, setNews] = useState<PaperNews | null>(null);
  const [none, setNone] = useState(false);
  const [now, setNow] = useState<PaperSeen | null>(null);

  const check = useCallback(async (uploaded = false) => {
    const d = await fetch("/api/paper", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!d?.enabled) return;
    const bets: PaperBet[] = d.bets ?? [], seen = read();
    if (!seen) write(seenNow(bets)); // first visit: start from here instead of announcing every past bet
    const n = seen && paperNews(bets, seen);
    setNow(seenNow(bets));
    setNews(n);
    if (n) setNone(false);
    else if (uploaded) setNone(true);
  }, []);

  useEffect(() => {
    const tick = () => { if (!document.hidden) void check(); };
    const ran = () => void check(true);
    tick();
    const t = setInterval(tick, EVERY);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener(PAPER_RAN, ran);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); window.removeEventListener(PAPER_RAN, ran); };
  }, [check]);

  if (!news && !none) return null;
  const close = () => { if (now) write(now); setNews(null); setNone(false); };
  return (
    <div role="status" className="fixed inset-x-3 bottom-3 z-40 rounded-xl border border-line-2 bg-panel p-4 shadow-2xl sm:left-auto sm:right-5 sm:bottom-5 sm:w-[340px]">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[14px] font-semibold text-strong">Paper Trades run complete</h2>
        <button onClick={close} aria-label="Close" className="-mr-1.5 -mt-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-panel-2 hover:text-fg"><IX className="h-4 w-4" /></button>
      </div>
      {news?.added.map((a) => (
        <p key={a.sport} className="mt-1 flex items-start gap-1.5 text-[13.5px] text-fg">
          <b className="shrink-0 text-strong">{plural(a.count, `new ${a.sport} bet`)}</b><span>·</span>
          {a.games.length > 3 ? `${a.games.length} games` : <span className="flex flex-wrap gap-x-3 gap-y-1">{a.games.map((g) => {
            const [one, two] = g.split("–");
            return <span key={g} className="inline-flex items-center gap-1 whitespace-nowrap"><Mark sport={a.sport} abbr={one} /><span className="text-dim">–</span><Mark sport={a.sport} abbr={two} /></span>;
          })}</span>}
        </p>
      ))}
      {!!news?.settled && (
        <p className="mt-1 text-[13.5px] text-fg"><b className="text-strong">{plural(news.settled, "bet")} settled</b> · {news.won}–{news.lost} · <span className={cx("font-semibold", news.profit > 0 ? "text-pos" : news.profit < 0 ? "text-neg" : "")}>{money(news.profit)}</span></p>
      )}
      {!news && <p className="mt-1 text-[13.5px] text-muted">Checked your new projections. No new bets.</p>}
      {news && <Link href="/paper" onClick={close} className="mt-3 flex h-9 items-center justify-center rounded-lg bg-panel-2 text-[13px] font-semibold text-strong hover:bg-line">View Bets</Link>}
    </div>
  );
}

"use client";
import { useCallback, useEffect, useState } from "react";
import { unseenUpdates, type SiteUpdate } from "@/lib/updates";
import PopupCard from "./PopupCard";
import { cx } from "./ui";

const KEY = "propsim-updates-closed";
const EVERY = 2 * 60 * 1000;
const read = (): string[] => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(x) ? x : []; } catch { return []; } };
const write = (ids: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(ids.slice(-50))); } catch { /* storage blocked */ } };

/** Pop-ups for the scheduled site checks, like the Paper Trades one. Each stays until you open or close it. */
export default function UpdatePopup() {
  const [list, setList] = useState<SiteUpdate[]>([]);
  const check = useCallback(async () => {
    const d = await fetch("/api/updates", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d) setList(unseenUpdates(d.updates, read(), Date.now()));
  }, []);
  useEffect(() => {
    const tick = () => { if (!document.hidden) void check(); };
    tick();
    const t = setInterval(tick, EVERY);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [check]);

  const close = (id: string) => { write([...read(), id]); setList((l) => l.filter((u) => u.id !== id)); };
  return list.map((u) => (
    <PopupCard key={u.id} title={u.title} onClose={() => close(u.id)} link={u.link}>
      {u.lines.map((l, i) => (
        <p key={i} className="mt-1 text-[13.5px] text-fg"><b className={cx(l.tone === "good" ? "text-pos" : l.tone === "bad" ? "text-neg" : "text-strong")}>{l.bold}</b>{l.text && <> · {l.text}</>}</p>
      ))}
    </PopupCard>
  ));
}

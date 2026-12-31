"use client";
import { useEffect, useState } from "react";
import { useAccess } from "@/store/access";
import { useApp } from "@/store/app";
import { refreshNow, useData } from "@/store/data";
import { cx } from "../ui";

/** Header: Odds API credits left and a button to re-pull this sport's odds. Only for the people in REFRESH_USERS; the server checks too. */
export default function OddsRefresh() {
  const sport = useApp((s) => s.sport);
  const allowed = useAccess((s) => s.canRefresh);
  const live = useData((s) => s.odds[sport]?.meta?.provider === "oddsapi");
  const updatedAt = useData((s) => s.odds[sport]?.updatedAt);
  const [credits, setCredits] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const show = allowed && live;

  // again whenever new odds arrive, since pulling them is what spends credits
  useEffect(() => {
    if (!show) return;
    let on = true;
    fetch(`/api/refresh/${sport}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d: { credits?: number | null } | null) => { if (on && d?.credits != null) setCredits(d.credits); }).catch(() => null);
    return () => { on = false; };
  }, [show, sport, updatedAt]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(t);
  }, [msg]);

  if (!show) return null;
  const onRefresh = async () => {
    setBusy(true);
    setMsg(null);
    try { setMsg(await refreshNow(sport)); } catch { setMsg("Refresh failed. Check your connection."); } finally { setBusy(false); }
  };
  const left = credits != null ? `${credits.toLocaleString("en-US")} credits left` : null;
  return (
    <div className="relative flex shrink-0 items-center gap-2">
      {left && <span className="hidden whitespace-nowrap text-xs tabular-nums text-muted xl:inline">{left}</span>}
      <button onClick={onRefresh} disabled={busy} aria-label={`Refresh ${sport} odds`} title={`Re-pull every book's ${sport} odds now (spends credits; once per 5 min)${left ? `. ${left}` : ""}`}
        className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-2.5 text-xs font-semibold text-muted hover:text-fg disabled:opacity-50">
        <span aria-hidden className={cx("inline-block", busy && "animate-spin")}>↻</span><span className="hidden xl:inline">{busy ? "Refreshing…" : "Refresh"}</span>
      </button>
      {msg && <div role="status" className="absolute right-0 top-10 z-50 w-max max-w-[240px] rounded-lg border border-line-2 bg-panel px-3 py-2 text-xs text-warn shadow-2xl">{msg}</div>}
    </div>
  );
}

"use client";
import { pushSet } from "@/lib/account/client";
import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ArchivedSet } from "@/lib/archive/types";
import { STATS } from "@/lib/markets";
import { useApp } from "@/store/app";
import { cx } from "../ui";
import { UNABATED_NBA_HEADER, UNABATED_NFL_HEADER, fillDoubles, toCsv, toUnabatedNba, toUnabatedNfl, unabatedPosition } from "@/lib/archive/format";
import { IDownload, ITrash } from "../icons";

const EXTRA: Record<string, string> = { dd: "Double-Double", td: "Triple-Double", fd: "FD Pts", dk: "DK Pts" };
const NBA_SHORT: Record<string, string> = { pts: "PTS", reb: "REB", ast: "AST", fg3m: "3PM", stl: "STL", blk: "BLK", tov: "TOV", dd: "DD", td: "TD", fd: "FD Pts", dk: "DK Pts" };
const NBA_ORDER = ["pts", "reb", "ast", "fg3m", "stl", "blk", "tov", "dd", "td", "fd", "dk"];

export default function ArchiveDetail({ id }: { id: string }) {
  const [set, setSet] = useState<ArchivedSet | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: "pts", dir: -1 });
  const router = useRouter();
  const app = useApp();

  useEffect(() => {
    fetch(`/api/archive/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => {
        const d: ArchivedSet = await r.json();
        if (!r.ok) throw new Error((d as unknown as { error?: string }).error ?? r.statusText);
        if (d.sport === "NBA") {
          // older saves: fill double/triple-double, and add the DFS point totals shown in the Unabated file
          const rows = fillDoubles(d.rows).rows;
          const un = toUnabatedNba(rows);
          d.rows = rows.map((r, i) => ({ ...r, values: { ...r.values, fd: Number(un[i].fd_points), dk: Number(un[i].dk_points) } }));
        }
        setSet(d);
      })
      .catch((e) => setErr(String(e.message ?? e)));
  }, [id]);

  const cols = useMemo(() => {
    if (!set) return [];
    const present = new Set(set.rows.flatMap((r) => Object.keys(r.values ?? {})));
    if (set.sport === "NBA") return NBA_ORDER.filter((k) => present.has(k)).map((k) => ({ key: k, label: NBA_SHORT[k] ?? k }));
    const known = STATS[set.sport].filter((s) => present.has(s.key)).map((s) => ({ key: s.key, label: s.label }));
    const extra = [...present].filter((k) => !known.some((c) => c.key === k)).map((k) => ({ key: k, label: EXTRA[k] ?? k }));
    return [...known, ...extra];
  }, [set]);
  const hasMin = !!set?.rows.some((r) => r.minutes != null);
  const rows = useMemo(() => {
    if (!set) return [];
    const needle = q.trim().toLowerCase();
    const list = set.rows.filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.team.toLowerCase().includes(needle));
    const val = (r: ArchivedSet["rows"][number]) => (sort.k === "name" ? r.name : sort.k === "team" ? r.team : sort.k === "min" ? r.minutes ?? -1 : r.values?.[sort.k] ?? -1);
    return [...list].sort((a, b) => { const x = val(a), y = val(b); return (typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)) * sort.dir; });
  }, [set, q, sort]);

  const csv = () => {
    if (!set) return;
    if (set.sport === "NBA") return download(toCsv(UNABATED_NBA_HEADER, toUnabatedNba(set.rows)));
    if (set.sport === "NFL" || set.sport === "CFB") return download(toCsv(UNABATED_NFL_HEADER, toUnabatedNfl(set.rows)));
    const head = ["Player", "Team", "Pos", "Opp", ...(hasMin ? ["Snaps"] : []), ...cols.map((c) => c.label)];
    const lines = set.rows.map((r) => [r.name, r.team, r.pos ?? "", r.opp ?? "", ...(hasMin ? [r.minutes ?? ""] : []), ...cols.map((c) => r.values?.[c.key] ?? "")]);
    download([head, ...lines].map((l) => l.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(",")).join("\n"));
  };
  const download = (text: string) => {
    if (!set) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = `${(set.fileName ?? set.name).replace(/\.(csv|xlsx|xls)$/i, "")}.csv`;
    a.click();
  };
  const loadToday = () => {
    if (!set) return;
    const nid = `set-${Date.now().toString(36)}`;
    app.upsertSet({ id: nid, sport: set.sport, name: `${set.name} (reloaded)`, fileName: set.fileName, createdAt: new Date().toISOString(), rows: set.rows, archived: true });
    app.set({ activeSet: { ...app.activeSet, [set.sport]: nid }, sport: set.sport });
    void pushSet(nid);
    router.push("/");
  };
  const remove = async () => {
    if (!set || !confirm(`Delete "${set.fileName ?? set.name}" from the archive? This can't be undone.`)) return;
    await fetch(`/api/archive/${encodeURIComponent(set.id)}`, { method: "DELETE" });
    router.push("/projections/archive");
  };

  if (err) return <div className="mx-auto max-w-[1400px] pt-2"><Link href="/projections/archive" className="text-[13px] text-muted hover:text-fg">← Archive</Link><p className="mt-3 text-neg">{err}</p></div>;
  if (!set) return <div className="p-8 text-muted">Loading…</div>;
  const up = new Date(set.uploadedAt);
  const th = (k: string, label: string, right = true) => (
    <th className={cx("cursor-pointer select-none whitespace-nowrap px-3 py-2 font-medium hover:text-fg", right ? "text-right" : "text-left")} onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : k === "name" || k === "team" ? 1 : -1 }))}>
      {label}{sort.k === k ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 pb-6 pt-2">
      <Link href="/projections/archive" className="text-[13px] text-muted hover:text-fg">← Archive</Link>
      <div className="!mt-1 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="break-words text-[22px] font-bold leading-tight tracking-[-0.02em] text-strong sm:text-[26px]">{set.fileName ?? set.name}</h1>
          <div className="mt-1 text-[13px] text-muted">
            {set.sport} · Uploaded {up.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" })} at {up.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            {" · "}{set.rows.length} players
            {set.sourceFile && <> · uploaded as {set.sourceFile}</>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={csv} className="flex h-9 items-center gap-1.5 rounded-lg bg-panel-2 px-3.5 text-[13.5px] font-semibold text-fg ring-1 ring-line-2 hover:bg-line"><IDownload />Download CSV</button>
          <button onClick={loadToday} className="h-9 rounded-lg bg-panel-2 px-3.5 text-[13.5px] font-semibold text-fg ring-1 ring-line-2 hover:bg-line" title="Use these projections against today's lines">Load for Today</button>
          <button onClick={remove} className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:text-neg"><ITrash className="h-3.5 w-3.5" />Delete</button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player or team" className="h-9 w-64 rounded-lg bg-panel px-3 text-[14px] outline-none focus:ring-1 focus:ring-line-2" />
        <span className="text-[13px] text-muted">{rows.length} shown</span>
      </div>

      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full text-[13px] tabular-nums">
          <thead className="sticky top-0 z-10 bg-bg text-[12.5px] text-dim">
            <tr>
              {th("name", "Player", false)}{th("team", "Team", false)}
              <th className="px-3 text-left font-medium">Pos</th><th className="px-3 text-left font-medium">Opp</th>
              {hasMin && th("min", set.sport === "NBA" ? "Min" : "Snaps")}
              {cols.map((c) => <Fragment key={c.key}>{th(c.key, c.label)}</Fragment>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.name}-${r.team}-${i}`} className="border-t border-line hover:bg-panel/60">
                <td className="whitespace-nowrap px-3 py-2 font-semibold text-strong">{r.name}</td>
                <td className="px-3">{r.team}</td>
                <td className="whitespace-nowrap px-3 text-muted">{set.sport === "NBA" ? unabatedPosition(r.pos) || r.pos : r.pos ?? ""}</td>
                <td className="px-3 text-muted">{r.opp ?? ""}</td>
                {hasMin && <td className="px-3 text-right">{r.minutes != null ? r.minutes.toFixed(1) : ""}</td>}
                {cols.map((c) => { const v = r.values?.[c.key]; return <td key={c.key} className="px-3 text-right">{v == null ? "" : c.key === "dd" || c.key === "td" ? `${(v * 100).toFixed(1)}%` : v.toFixed(2)}</td>; })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

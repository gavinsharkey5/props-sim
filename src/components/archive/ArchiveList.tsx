"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { importArchiveFiles } from "@/lib/archive/client";
import Link from "next/link";
import type { ArchiveEntry } from "@/lib/archive/types";
import { cx } from "../ui";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function ArchiveList() {
  const [entries, setEntries] = useState<ArchiveEntry[] | null>(null);
  const [err, setErr] = useState("");
  const [sport, setSport] = useState<"All" | "NBA" | "NFL" | "CFB">("All");
  const [busy, setBusy] = useState<string>("");
  const [report, setReport] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () => fetch("/api/archive", { cache: "no-store" })
    .then((r) => r.json())
    .then((d) => { if (d.enabled === false) setErr("Archive storage isn't connected on this deployment."); else if (d.error) setErr(d.error); setEntries(d.entries ?? []); })
    .catch((e) => { setErr(String(e)); setEntries([]); });
  useEffect(() => { void load(); }, []);

  const onFiles = async (files: File[]) => {
    if (!files.length) return;
    setReport("");
    setBusy("Reading files…");
    const res = await importArchiveFiles(files, sport === "All" ? "NBA" : sport, (d, t) => setBusy(`Saving ${d} of ${t}…`));
    setBusy("");
    const bad = res.filter((r) => !r.ok);
    setReport(`Added ${res.length - bad.length} file${res.length - bad.length === 1 ? "" : "s"} to the archive.${bad.length ? ` Skipped ${bad.length}: ${bad.map((b) => `${b.name} (${b.error})`).join("; ")}` : ""}`);
    void load();
  };

  const shown = useMemo(() => (entries ?? []).filter((e) => sport === "All" || e.sport === sport), [entries, sport]);
  // group by the local date of the upload
  const groups = useMemo(() => {
    const m = new Map<string, ArchiveEntry[]>();
    for (const e of shown) { const k = fmtDate(e.uploadedAt); m.set(k, [...(m.get(k) ?? []), e]); }
    return [...m.entries()];
  }, [shown]);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title text-xl font-bold">Projection archive</h1>
        <div className="flex rounded-lg border border-line bg-panel p-0.5 text-[13px]">
          {(["All", "NBA", "NFL", "CFB"] as const).map((s) => (
            <button key={s} onClick={() => setSport(s)} className={cx("rounded-md px-3 py-1.5", sport === s ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")}>{s}</button>
          ))}
        </div>
        <button onClick={() => fileRef.current?.click()} disabled={!!busy} className="ml-auto rounded-lg bg-pos px-3 py-1.5 text-[13px] font-semibold text-on-accent disabled:opacity-60">{busy || "Add past files"}</button>
        <input ref={fileRef} type="file" multiple accept=".csv,.xlsx,.xls,.zip" hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void onFiles(f); }} />
        <Link href="/projections" className="rounded-lg border border-line px-3 py-1.5 text-[13px] font-semibold text-muted hover:text-fg">← Projections</Link>
      </div>
      {report && <p className="rounded-lg border border-line bg-panel px-3 py-2 text-[13px]">{report}</p>}
      <p className="text-[13px] text-muted">Every projection file you upload is saved here, named by the date and time it was uploaded. At the start of each new day, yesterday&apos;s projections are unloaded from the site and kept here. Add older files (CSV or a .zip of them) with <b>Add past files</b>.</p>
      {err && <p className="text-[13px] text-neg">{err}</p>}

      {entries == null ? <div className="p-8 text-muted">Loading…</div> : !shown.length ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center text-muted">No archived projections yet. Upload a file on Projections and it will appear here.</div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-panel">
          <table className="w-full text-[14px]">
            <thead className="bg-panel-2 text-left text-[11px] uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-2.5">Uploaded</th><th className="px-3">Sport</th><th className="px-3">Source</th><th className="px-3 text-right">Players</th><th className="hidden px-3 text-right sm:table-cell">Matched</th><th className="px-4" /></tr>
            </thead>
            <tbody>
              {groups.map(([day, list]) => (
                <GroupRows key={day} day={day} list={list} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function GroupRows({ day, list }: { day: string; list: ArchiveEntry[] }) {
  return (
    <>
      <tr className="border-t border-line bg-panel-2/40"><td colSpan={6} className="px-4 py-1.5 text-[12px] font-semibold text-muted">{day}</td></tr>
      {list.map((e) => (
        <tr key={e.id} className="border-t border-line/60 hover:bg-panel-2/40">
          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{fmtTime(e.uploadedAt)}</td>
          <td className="px-3"><span className="rounded-md bg-panel-2 px-1.5 py-0.5 text-[11px] font-bold">{e.sport}</span></td>
          <td className="max-w-[340px] px-3">
            <Link href={`/projections/archive/${e.id}`} className="block truncate font-semibold text-pos hover:underline">{e.fileName ?? e.name}</Link>
            {e.sourceFile && <div className="truncate text-[12px] text-muted">Uploaded as {e.sourceFile}</div>}
          </td>
          <td className="px-3 text-right tabular-nums">{e.players}</td>
          <td className="hidden px-3 text-right tabular-nums text-muted sm:table-cell">{e.matched}</td>
          <td className="px-4 text-right"><Link href={`/projections/archive/${e.id}`} className="text-[13px] font-semibold text-muted hover:text-fg">View →</Link></td>
        </tr>
      ))}
    </>
  );
}

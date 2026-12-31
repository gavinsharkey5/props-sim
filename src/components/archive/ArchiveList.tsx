"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { importArchiveFiles } from "@/lib/archive/client";
import Link from "next/link";
import type { ArchiveEntry } from "@/lib/archive/types";
import { cx } from "../ui";
import { AutoTag } from "../UploadStatusLine";
import { isAutoFile } from "@/lib/autoUpload";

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
    <div className="mx-auto max-w-[1400px] space-y-4 pb-6 pt-2">
      <div>
        <Link href="/projections" className="text-[13px] text-muted hover:text-fg">← Projections</Link>
        <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">Projection Archive</h1>
        <p className="mt-1 max-w-3xl text-[14px] text-muted">Every upload, kept after it comes off the site</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-9 rounded-lg bg-panel p-0.5 text-[13px]">
          {(["All", "NBA", "NFL", "CFB"] as const).map((s) => (
            <button key={s} aria-pressed={sport === s} onClick={() => setSport(s)} className={cx("rounded-md px-3", sport === s ? "bg-panel-2 font-semibold text-strong" : "text-muted hover:text-fg")}>{s}</button>
          ))}
        </div>
        <button onClick={() => fileRef.current?.click()} disabled={!!busy} title="CSV, Excel, or a .zip of them" className="ml-auto h-9 rounded-lg bg-panel-2 px-3.5 text-[13.5px] font-semibold text-fg ring-1 ring-line-2 hover:bg-line disabled:opacity-60">{busy || "Add past files"}</button>
        <input ref={fileRef} type="file" multiple accept=".csv,.xlsx,.xls,.zip" hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void onFiles(f); }} />
      </div>
      {report && <p className="rounded-lg bg-panel px-3 py-2 text-[13px]">{report}</p>}
      {err && <p className="text-[13px] text-neg">{err}</p>}

      {entries == null ? <div className="p-8 text-muted">Loading…</div> : !shown.length ? (
        <div className="rounded-xl bg-panel p-10 text-center text-[14px] text-muted">No archived projections yet. Upload a file on Projections and it will appear here.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead className="text-left text-[12.5px] text-dim">
              <tr><th className="pb-2 pr-3 font-medium">Uploaded</th><th className="px-3 pb-2 font-medium">Sport</th><th className="px-3 pb-2 font-medium">File</th><th className="px-3 pb-2 text-right font-medium">Players</th><th className="hidden px-3 pb-2 text-right font-medium sm:table-cell">Matched</th></tr>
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
      <tr className="border-t border-line"><td colSpan={5} className="pb-1.5 pt-5 text-[14px] font-semibold text-strong">{day}</td></tr>
      {list.map((e) => (
        <tr key={e.id} className="border-t border-line hover:bg-panel/60">
          <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums text-muted">{fmtTime(e.uploadedAt)}{isAutoFile(e.sourceFile) && <AutoTag />}</td>
          <td className="px-3">{e.sport}</td>
          <td className="max-w-[180px] px-3 sm:max-w-[520px]">
            <Link href={`/projections/archive/${e.id}`} className="block truncate font-semibold text-strong hover:underline">{e.fileName ?? e.name}</Link>
            {e.sourceFile && <div className="truncate text-[12px] text-muted">Uploaded as {e.sourceFile}</div>}
          </td>
          <td className="px-3 text-right tabular-nums">{e.players}</td>
          <td className="hidden px-3 text-right tabular-nums text-muted sm:table-cell">{e.matched}</td>
        </tr>
      ))}
    </>
  );
}

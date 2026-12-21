"use client";
import { useRef, useState } from "react";
import { parseModel, type Workbook } from "@/lib/model/parse";
import { setModel, useModel } from "@/lib/model/useModel";
import { IUpload } from "../icons";
import { cx } from "../ui";

/** Upload the NFL Mastersheet (.xlsx): parsed here in the browser, only the model JSON is sent. */
export default function ModelUpload() {
  const { model } = useModel();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ busy?: boolean; msg?: string; err?: boolean }>({});
  const onFile = async (f: File) => {
    setState({ busy: true });
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const sheets: Workbook = {};
      for (const n of wb.SheetNames) sheets[n] = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, blankrows: false });
      const m = parseModel(sheets, f.name);
      const nTeams = Object.keys(m.teams).length;
      if (!m.players.length || nTeams < 30) throw new Error("This doesn't look like the Mastersheet (needs wr_rank, rb_rank, te_rank, opc_rank…)");
      const r = await fetch("/api/model", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(m) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Upload failed (${r.status})`);
      setModel(m);
      setState({ msg: `Loaded ${m.players.length} players, ${nTeams} teams` });
    } catch (e) {
      setState({ err: true, msg: e instanceof Error ? e.message : "Upload failed" });
    } finally {
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="text-right text-[12px] leading-tight text-dim">
        {state.msg ? <span className={state.err ? "text-neg" : "text-pos"}>{state.msg}</span>
          : model ? <>{model.fileName}<br />Updated {new Date(model.uploadedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</>
          : "No Mastersheet uploaded yet"}
      </div>
      <button onClick={() => input.current?.click()} disabled={state.busy}
        className={cx("flex h-9 items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold", model ? "border border-line bg-panel text-fg hover:bg-panel-2" : "bg-fg text-bg hover:opacity-90", state.busy && "opacity-60")}>
        <IUpload className="h-4 w-4" />{state.busy ? "Reading…" : model ? "Replace Mastersheet" : "Upload Mastersheet"}
      </button>
      <input ref={input} type="file" accept=".xlsx,.xlsm,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
    </div>
  );
}

"use client";
import { useMemo, useRef, useState } from "react";
import { useApp, type ProjectionRow, type ProjectionSet } from "@/store/app";
import { useSportData } from "@/store/data";
import { autoMap, buildRows, normName, parseCsvText, parseFile, targetFields, type ParsedFile } from "@/lib/projections";
import { SPORTS, type Sport } from "@/lib/types";
import { cx } from "../ui";
import { IDownload, IUpload } from "../icons";
import Link from "next/link";
import { archiveNow } from "@/lib/archive/client";

type Step = "idle" | "map" | "review";

export default function ProjectionsPage() {
  const app = useApp();
  const { sport, setSport, projectionSets, activeSet, templates, aliases } = app;
  const { slate } = useSportData(sport);
  const [step, setStep] = useState<Step>("idle");
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<ProjectionRow[]>([]);
  const [setName, setSetName] = useState("");
  const [tplName, setTplName] = useState("");
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const players = useMemo(() => (slate ? Object.values(slate.players) : []), [slate]);
  const fields = targetFields(sport);
  const sets = projectionSets.filter((s) => s.sport === sport);

  const start = (p: ParsedFile, name: string) => {
    setParsed(p);
    setFileName(name);
    setMapping(autoMap(p.columns, sport));
    setSetName(name.replace(/\.(csv|xlsx|xls)$/i, ""));
    setStep("map");
    setErr("");
  };

  const onFile = async (f: File) => {
    try { start(await parseFile(f), f.name); } catch (e) { setErr(`Could not read file: ${e}`); }
  };

  const loadSample = async () => {
    const r = await fetch(`/api/sample-projections/${sport}`);
    start(parseCsvText(await r.text()), `Sample ${sport}`);
  };

  const toReview = () => {
    if (!parsed || !slate) return;
    if (!mapping.player && !(mapping.first_name && mapping.last_name)) { setErr("Map the Player column (or First + Last name)."); return; }
    setRows(buildRows(parsed, mapping, sport, players, slate.teams, aliases));
    setStep("review");
    setErr("");
  };

  const save = () => {
    const id = `set-${Date.now().toString(36)}`;
    const sample = fileName.startsWith("Sample ");
    const s: ProjectionSet = { id, name: setName || "Untitled", sport, createdAt: new Date().toISOString(), rows, fileName: sample ? undefined : fileName, sample };
    app.upsertSet(s);
    if (!sample) archiveNow(s);
    app.set({ activeSet: { ...activeSet, [sport]: id } });
    // remember manual matches as aliases
    const al = { ...aliases };
    for (const r of rows) if (r.playerId && (r.matchScore ?? 0) < 0.93) al[`${normName(r.name)}|${r.team.toUpperCase()}`] = r.playerId;
    app.set({ aliases: al });
    setStep("idle");
    setParsed(null);
  };

  const matched = rows.filter((r) => r.playerId).length;
  const unmatched = rows.filter((r) => !r.playerId);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title text-xl font-bold">Projections</h1>
        <Link href="/projections/archive" className="ml-auto order-last rounded-lg border border-line px-3 py-1.5 text-[13px] font-semibold text-muted hover:text-fg sm:order-none">Archive →</Link>
        <div className="flex rounded-lg border border-line bg-panel p-0.5 text-xs">
          {SPORTS.map((s) => <button key={s} onClick={() => { setSport(s as Sport); setStep("idle"); }} className={cx("rounded-md px-3 py-1.5", sport === s ? "bg-panel-2 text-fg" : "text-muted")}>{s}</button>)}
        </div>
      </div>

      {step === "idle" && (
        <section
          className="rounded-xl border border-dashed border-line-2 bg-panel p-8 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
        >
          <IUpload className="mx-auto mb-3 h-8 w-8 text-muted" />
          <p className="mb-1 font-medium">Drop a CSV or XLSX of {sport} projections</p>
          <p className="mb-4 text-sm text-muted">One row per player: name, team, and a column per stat (mean). Optional std-dev and minutes/snaps columns.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button onClick={() => fileRef.current?.click()} className="h-10 rounded-lg bg-pos px-4 text-sm font-semibold text-on-accent">Choose file</button>
            <button onClick={loadSample} className="h-10 rounded-lg border border-line px-4 text-sm text-muted hover:text-fg">Try sample projections</button>
            <a href={`/api/sample-projections/${sport}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm text-muted hover:text-fg"><IDownload /> Sample CSV</a>
          </div>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
          {err && <p className="mt-3 text-sm text-neg">{err}</p>}
        </section>
      )}

      {step === "map" && parsed && (
        <section className="rounded-xl border border-line bg-panel p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Map columns · <span className="text-muted">{fileName} ({parsed.rows.length} rows)</span></h2>
            <div className="ml-auto flex items-center gap-2 text-xs">
              {templates.length > 0 && (
                <select className="h-8 rounded-md border border-line bg-panel-2 px-2" defaultValue="" onChange={(e) => { const t = templates.find((x) => x.name === e.target.value); if (t) setMapping(Object.fromEntries(Object.entries(t.mapping).filter(([, c]) => parsed.columns.includes(c)))); }}>
                  <option value="">Apply template…</option>
                  {templates.map((t) => <option key={t.name}>{t.name}</option>)}
                </select>
              )}
              <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Template name" className="h-8 w-36 rounded-md border border-line bg-panel-2 px-2" />
              <button onClick={() => { if (!tplName) return; app.set({ templates: [...templates.filter((t) => t.name !== tplName), { name: tplName, mapping }] }); }} className="h-8 rounded-md border border-line px-2 text-muted hover:text-fg">Save template</button>
            </div>
          </div>
          <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className={cx("flex items-center gap-2 text-sm", f.kind === "sd" && !mapping[f.key] && "opacity-60")}>
                <span className="w-48 shrink-0 truncate text-muted">{f.label}{f.required && <span className="text-neg"> *</span>}</span>
                <select value={mapping[f.key] ?? ""} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })} className={cx("h-8 min-w-0 flex-1 rounded-md border bg-panel-2 px-2 text-sm", mapping[f.key] ? "border-pos/40" : "border-line")}>
                  <option value="">—</option>
                  {parsed.columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-4 overflow-x-auto rounded-lg border border-line">
            <table className="text-xs">
              <thead><tr>{parsed.columns.map((c) => <th key={c} className="whitespace-nowrap border-b border-line px-2 py-1 text-left text-muted">{c}</th>)}</tr></thead>
              <tbody>{parsed.rows.slice(0, 4).map((r, i) => <tr key={i}>{parsed.columns.map((c) => <td key={c} className="whitespace-nowrap px-2 py-1">{r[c]}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {err && <p className="mt-3 text-sm text-neg">{err}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={() => setStep("idle")} className="h-9 rounded-lg border border-line px-4 text-sm text-muted">Cancel</button>
            <button onClick={toReview} className="h-9 rounded-lg bg-pos px-4 text-sm font-semibold text-on-accent">Match players →</button>
          </div>
        </section>
      )}

      {step === "review" && (
        <section className="rounded-xl border border-line bg-panel p-4">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="font-semibold">Review matches</h2>
            <span className="text-sm text-pos">{matched} matched</span>
            {unmatched.length > 0 && <span className="text-sm text-warn">{unmatched.length} unmatched</span>}
            <input value={setName} onChange={(e) => setSetName(e.target.value)} placeholder="Set name, e.g. My NFL Wk 9" className="ml-auto h-9 w-56 rounded-lg border border-line bg-panel-2 px-3 text-sm" />
            <button onClick={() => setStep("map")} className="h-9 rounded-lg border border-line px-3 text-sm text-muted">Back</button>
            <button onClick={save} className="h-9 rounded-lg bg-pos px-4 text-sm font-semibold text-on-accent">Save & activate</button>
          </div>
          {unmatched.length > 0 && <p className="mb-2 text-xs text-muted">Pick the right player for anything unmatched (players not on today&apos;s slate can be left as-is). Manual matches are remembered for next time.</p>}
          <div className="max-h-[60vh] overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-panel-2 text-[11px] uppercase text-muted">
                <tr><th className="px-3 py-2 text-left">Uploaded</th><th className="px-3 text-left">Team</th><th className="px-3 text-left">Matched to</th><th className="px-3 text-left">Stats</th></tr>
              </thead>
              <tbody>
                {[...rows].sort((a, b) => (a.playerId ? 1 : 0) - (b.playerId ? 1 : 0)).map((r) => {
                  const i = rows.indexOf(r);
                  return (
                    <tr key={i} className="border-t border-line/60">
                      <td className="px-3 py-1.5">{r.name}</td>
                      <td className="px-3 text-muted">{r.team}</td>
                      <td className="px-3">
                        <select value={r.playerId ?? ""} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, playerId: e.target.value || null, matchScore: 0.5 } : x)))} className={cx("h-8 w-56 rounded-md border bg-panel-2 px-2 text-sm", r.playerId ? "border-line" : "border-warn/60")}>
                          <option value="">— not on slate —</option>
                          {players.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name} ({slate?.teams[p.teamId].abbr})</option>)}
                        </select>
                      </td>
                      <td className="px-3 text-xs text-muted">{Object.keys(r.values).length} stats{Object.keys(r.sds).length ? ` · ${Object.keys(r.sds).length} sd` : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* saved sets */}
      <section className="rounded-xl border border-line bg-panel p-4">
        <h2 className="mb-3 font-semibold">Saved {sport} projection sets</h2>
        {!sets.length ? <p className="text-sm text-muted">None yet.</p> : (
          <div className="space-y-2">
            {sets.map((s) => {
              const on = activeSet[sport] === s.id;
              return (
                <div key={s.id} className={cx("flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2", on ? "border-pos/50 bg-pos/5" : "border-line")}>
                  <input defaultValue={s.name} onBlur={(e) => app.upsertSet({ ...s, name: e.target.value || s.name })} className="min-w-0 flex-1 bg-transparent font-medium outline-none" />
                  <span className="text-xs text-muted">
                    {s.blend ? `Blend: ${s.blend.map((b) => `${sets.find((x) => x.id === b.setId)?.name ?? "?"} ${Math.round(b.weight * 100)}%`).join(" + ")}` : `${s.rows.filter((r) => r.playerId).length}/${s.rows.length} matched`} · {new Date(s.createdAt).toLocaleDateString()}
                  </span>
                  <button onClick={() => app.set({ activeSet: { ...activeSet, [sport]: on ? null : s.id } })} className={cx("h-8 rounded-md px-3 text-xs font-medium", on ? "bg-pos text-on-accent" : "border border-line text-muted hover:text-fg")}>{on ? "Active" : "Activate"}</button>
                  <button onClick={() => { if (confirm(`Delete "${s.name}"?`)) app.deleteSet(s.id); }} className="h-8 rounded-md px-2 text-xs text-neg/80 hover:text-neg">Delete</button>
                </div>
              );
            })}
          </div>
        )}
        {sets.filter((s) => !s.blend).length >= 2 && <BlendBuilder sets={sets.filter((s) => !s.blend)} sport={sport} />}
      </section>

      {Object.keys(app.overrides).length > 0 && (
        <section className="rounded-xl border border-line bg-panel p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Manual overrides</h2>
            <button onClick={() => app.set({ overrides: {} })} className="text-xs text-neg">Clear all</button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(app.overrides).map(([k, v]) => {
              const [pid, mk] = [k.slice(0, k.lastIndexOf(":")), k.slice(k.lastIndexOf(":") + 1)];
              return <span key={k} className="rounded-md bg-panel-2 px-2 py-1">{slate?.players[pid]?.name ?? pid} · {mk}: <b>{v}</b> <button onClick={() => app.setOverride(k, null)} className="ml-1 text-neg">×</button></span>;
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function BlendBuilder({ sets, sport }: { sets: ProjectionSet[]; sport: Sport }) {
  const app = useApp();
  const [w, setW] = useState<Record<string, number>>(Object.fromEntries(sets.map((s) => [s.id, 50])));
  const [name, setName] = useState("Blend");
  return (
    <div className="mt-4 rounded-lg border border-line bg-panel-2/40 p-3">
      <h3 className="mb-2 text-sm font-semibold">Create a blend</h3>
      <div className="space-y-1.5">
        {sets.map((s) => (
          <label key={s.id} className="flex items-center gap-3 text-sm">
            <span className="w-40 truncate">{s.name}</span>
            <input type="range" min={0} max={100} value={w[s.id] ?? 0} onChange={(e) => setW({ ...w, [s.id]: +e.target.value })} className="flex-1 accent-green-500" />
            <span className="w-10 text-right text-xs text-muted">{w[s.id] ?? 0}</span>
          </label>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} className="h-8 flex-1 rounded-md border border-line bg-panel-2 px-2 text-sm" />
        <button
          onClick={() => {
            const total = Object.values(w).reduce((a, b) => a + b, 0) || 1;
            const id = `blend-${Date.now().toString(36)}`;
            app.upsertSet({ id, name, sport, createdAt: new Date().toISOString(), rows: [], blend: sets.map((s) => ({ setId: s.id, weight: (w[s.id] ?? 0) / total })).filter((b) => b.weight > 0) });
            app.set({ activeSet: { ...app.activeSet, [sport]: id } });
          }}
          className="h-8 rounded-md bg-pos px-3 text-xs font-semibold text-on-accent"
        >
          Save blend
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-dim">Weights are normalized. A player missing from one set uses the other sets&apos; values.</p>
    </div>
  );
}

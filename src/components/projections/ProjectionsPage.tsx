"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccess } from "@/store/access";
import { useApp, type ProjectionRow, type ProjectionSet } from "@/store/app";
import { useSportData } from "@/store/data";
import { autoMap, BY_HAND, buildRows, parseFile, targetFields, type ParsedFile } from "@/lib/projections";
import { useLinkedSets } from "@/lib/useProjections";
import type { Sport } from "@/lib/types";
import { cx } from "../ui";
import { TemplateButton } from "../LoadProjections";
import FitRow from "../FitRow";
import { FileChanges } from "../UploadChanges";
import { AutoTag, AutoUploads } from "../UploadStatusLine";
import { isAutoFile } from "@/lib/autoUpload";
import { IArchive, ITrash, IUpload } from "../icons";
import { MARKET_BY_KEY } from "@/lib/markets";
import Link from "next/link";
import { applyNewSet, trackUpload } from "@/store/upload";
import { chooseSet, pushSet, removeSet } from "@/lib/account/client";
import { SportTitleLogo } from "@/components/shell/nav";

type Step = "idle" | "map" | "review";

const PRIMARY = "h-9 shrink-0 rounded-lg bg-fg px-4 text-[13.5px] font-semibold text-bg hover:opacity-90";
const QUIET = "h-9 shrink-0 rounded-lg bg-panel-2 px-3.5 text-[13.5px] font-semibold text-fg ring-1 ring-line-2 hover:bg-line";
const FIELD = "h-9 min-w-0 rounded-lg border border-line bg-bg px-2.5 text-[13.5px] text-fg outline-none placeholder:text-dim focus:border-muted";
const H2 = "text-[17px] font-semibold tracking-[-0.01em] text-strong";
const added = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function ProjectionsPage() {
  const app = useApp();
  const { sport, activeSet, templates, aliases } = app;
  const { slate } = useSportData(sport);
  const [step, setStep] = useState<Step>("idle");
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<ProjectionRow[]>([]);
  const [setName, setSetName] = useState("");
  const [tplName, setTplName] = useState("");
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const players = useMemo(() => (slate ? Object.values(slate.players) : []), [slate]);
  const fields = targetFields(sport);
  const sets = useLinkedSets(sport).filter((s) => s.sport === sport && !s.sample);
  const showSample = useAccess((s) => s.defaultEdges); // the sample is the last-10 averages, which would show edges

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

  const toReview = () => {
    if (!parsed || !slate) return;
    if (!mapping.player && !(mapping.first_name && mapping.last_name)) { setErr("Map the Player column (or First + Last name)."); return; }
    setRows(buildRows(parsed, mapping, sport, players, slate.teams, aliases));
    setStep("review");
    setErr("");
  };

  const save = () => {
    const id = `set-${Date.now().toString(36)}`;
    const s: ProjectionSet = { id, name: setName || "Untitled", sport, createdAt: new Date().toISOString(), rows, fileName };
    const up = trackUpload(sport, fileName, 2);
    applyNewSet(s, up).catch((e) => up.fail(`Couldn't load this file. ${e instanceof Error ? e.message : String(e)}`));
    setStep("idle");
    setParsed(null);
  };

  // switching sport drops a half-finished import, so its rows can't be saved under the wrong sport
  useEffect(() => { setStep("idle"); setParsed(null); }, [sport]);

  const matched = rows.filter((r) => r.playerId).length;
  const unmatched = rows.filter((r) => !r.playerId);

  const current = sets.find((s) => s.id === activeSet[sport]);
  const sdFields = fields.filter((f) => f.kind === "sd");
  const mainFields = fields.filter((f) => f.kind !== "sd");
  const found = mainFields.filter((f) => mapping[f.key]).length;
  const sorted = useMemo(() => players.slice().sort((a, b) => a.name.localeCompare(b.name)), [players]);
  const columnPicker = (f: (typeof fields)[number]) => (
    <label key={f.key} className="flex items-center gap-3 text-[13.5px]">
      <span className={cx("w-36 shrink-0 leading-tight sm:w-44", mapping[f.key] ? "text-fg" : "text-muted")}>{f.label}{f.required && <span className="text-dim"> (required)</span>}</span>
      <select value={mapping[f.key] ?? ""} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })} className={cx(FIELD, "flex-1", !mapping[f.key] && "text-dim")}>
        <option value="">Not in File</option>
        {parsed?.columns.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  );

  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> Projections</h1>
          <p className="mt-1 text-[14px] text-muted">{current ? <>Using <b className="font-semibold text-fg">{current.name}</b></> : "Using last 10 averages (the default)"}</p>
        </div>
        <Link href="/projections/archive" className={cx(QUIET, "inline-flex items-center gap-1.5")}><IArchive />Archive</Link>
      </div>

      {step === "idle" && <AutoUploads />}

      {step === "idle" && (
        <section
          className={cx("mt-5 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-xl border border-dashed p-5", over ? "border-fg bg-panel-2" : "border-line-2 bg-panel")}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
        >
          <IUpload className="hidden h-7 w-7 shrink-0 text-muted sm:block" />
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-[15px] font-semibold text-strong">Drop a CSV or Excel file of {sport} projections</p>
            <p className="mt-0.5 text-[13px] text-muted">One row per player: name, team, and a column for each stat</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => fileRef.current?.click()} className={PRIMARY}>Choose File</button>
            <TemplateButton />
            {showSample && <a href={`/api/sample-projections/${sport}`} className="px-2 text-[13px] text-muted underline-offset-2 hover:text-fg hover:underline">Download sample CSV</a>}
          </div>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
          {err && <p className="w-full text-[13.5px] text-neg">{err}</p>}
        </section>
      )}

      {step === "map" && parsed && (
        <section className="mt-5 rounded-xl bg-panel p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className={H2}>Step 1 of 2: Check Columns</h2>
              <p className="mt-0.5 text-[13.5px] text-muted">{fileName} · {parsed.rows.length} rows · {found} of {mainFields.length} columns found</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setStep("idle"); setErr(""); }} className={QUIET}>Cancel</button>
              <button onClick={toReview} className={PRIMARY}>Match Players</button>
            </div>
          </div>
          {err && <p className="mt-3 text-[13.5px] text-neg">{err}</p>}
          <div className="mt-5 grid gap-x-8 gap-y-2 md:grid-cols-2 2xl:grid-cols-3">{mainFields.map(columnPicker)}</div>

          <details key={fileName} open={sdFields.some((f) => mapping[f.key])} className="mt-5 border-t border-line pt-3">
            <summary className="cursor-pointer py-1 text-[13.5px] font-semibold text-muted hover:text-fg">Standard deviation columns (optional)</summary>
            <div className="mt-3 grid gap-x-8 gap-y-2 md:grid-cols-2 2xl:grid-cols-3">{sdFields.map(columnPicker)}</div>
          </details>
          <details className="mt-3 border-t border-line pt-3">
            <summary className="cursor-pointer py-1 text-[13.5px] font-semibold text-muted hover:text-fg">Column Templates</summary>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {templates.length > 0 && (
                <select aria-label="Use a saved template" className={FIELD} defaultValue="" onChange={(e) => { const t = templates.find((x) => x.name === e.target.value); if (t) setMapping(Object.fromEntries(Object.entries(t.mapping).filter(([, c]) => parsed.columns.includes(c)))); }}>
                  <option value="">Use a Saved Template</option>
                  {templates.map((t) => <option key={t.name}>{t.name}</option>)}
                </select>
              )}
              <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="New template name" className={cx(FIELD, "w-48")} />
              <button disabled={!tplName} onClick={() => app.set({ templates: [...templates.filter((t) => t.name !== tplName), { name: tplName, mapping }] })} className={cx(QUIET, "disabled:opacity-50")}>Save Template</button>
            </div>
          </details>

          <h3 className="mt-5 border-t border-line pt-4 text-[13.5px] font-semibold text-muted">First Rows of Your File</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="text-[12.5px] tabular-nums">
              <thead><tr>{parsed.columns.map((c) => <th key={c} className="whitespace-nowrap py-1.5 pr-5 text-left font-medium text-dim">{c}</th>)}</tr></thead>
              <tbody>{parsed.rows.slice(0, 4).map((r, i) => <tr key={i} className="border-t border-line">{parsed.columns.map((c) => <td key={c} className="whitespace-nowrap py-1.5 pr-5">{r[c]}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      )}

      {step === "review" && (
        <section className="mt-5 rounded-xl bg-panel p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className={H2}>Step 2 of 2: Check Players</h2>
              <p className="mt-0.5 text-[13.5px] text-muted">{matched} of {rows.length} matched{unmatched.length > 0 && <span className="font-semibold text-warn"> · {unmatched.length} not matched</span>}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input aria-label="Name for this file" value={setName} onChange={(e) => setSetName(e.target.value)} placeholder="Name, e.g. My NFL Wk 9" className={cx(FIELD, "w-full sm:w-56")} />
              <button onClick={() => setStep("map")} className={QUIET}>Back</button>
              <button onClick={save} className={PRIMARY}>Save and Use</button>
            </div>
          </div>
          {unmatched.length > 0 && <p className="mt-3 text-[13px] text-muted">Players without a match are listed first. Pick the right player, or leave anyone who isn&apos;t on today&apos;s slate. Your picks are remembered next time.</p>}
          <ul className="mt-4 max-h-[62vh] overflow-y-auto xl:grid xl:grid-cols-2 xl:gap-x-10">
            {rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.playerId ? 1 : 0) - (b.r.playerId ? 1 : 0)).map(({ r, i }) => (
              <li key={i} className="flex items-center gap-4 border-t border-line py-2 pr-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-strong">{r.name}</span>
                  <span className="block text-[12px] text-dim">{[r.team, `${Object.keys(r.values).length} stats`, Object.keys(r.sds).length ? `${Object.keys(r.sds).length} std dev` : ""].filter(Boolean).join(" · ")}</span>
                </span>
                <select aria-label={`Match for ${r.name}`} value={r.playerId ?? ""} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, playerId: e.target.value || null, matchScore: BY_HAND } : x)))} className={cx(FIELD, "w-40 shrink-0 sm:w-64", !r.playerId && "border-warn/60 text-warn")}>
                  <option value="">Not on Slate</option>
                  {sorted.map((p) => <option key={p.id} value={p.id}>{p.name} ({slate?.teams[p.teamId].abbr})</option>)}
                </select>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className={H2}>Your {sport} Files</h2>
        {!sets.length ? <p className="mt-2 text-[14px] text-muted">None yet. Files you upload show up here, on every device you sign in on.</p> : (
          <ul className="mt-3 border-b border-line">
            {[...sets].reverse().map((s) => {
              const on = activeSet[sport] === s.id;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <span className="flex">
                      <input aria-label="File name" title="Click to rename" defaultValue={s.name} onBlur={(e) => { const name = e.target.value || s.name; if (name === s.name) return; app.upsertSet({ ...s, name }); void pushSet(s.id); }} className="-ml-1.5 min-w-0 max-w-md flex-1 truncate rounded-md bg-transparent px-1.5 py-0.5 text-[15px] font-semibold text-strong outline-none hover:bg-panel focus:bg-panel" />
                    </span>
                    <FitRow className="mt-0.5 items-center text-[12.5px] text-muted">
                      <span className={isAutoFile(s.fileName) ? "whitespace-nowrap" : undefined}>{s.blend ? `Blend of ${s.blend.map((b) => `${sets.find((x) => x.id === b.setId)?.name ?? "a deleted file"} ${Math.round(b.weight * 100)}%`).join(" + ")}` : `${s.rows.filter((r) => r.playerId).length} of ${s.rows.length} players matched`} · Added {added(s.createdAt)}</span>{isAutoFile(s.fileName) && <AutoTag />}
                    </FitRow>
                  </div>
                  <span className="flex items-center gap-1">
                    {on && <span className="mr-3 flex items-center gap-1.5 text-[13px] font-semibold text-strong"><span className="h-2 w-2 rounded-full bg-pos" />In Use</span>}
                    <button onClick={() => chooseSet(sport, on ? null : s.id)} className={QUIET}>{on ? "Stop Using" : "Use"}</button>
                    <button onClick={() => { if (confirm(`Delete "${s.name}"?`)) removeSet(s.id); }} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-muted hover:text-neg"><ITrash className="h-3.5 w-3.5" />Delete</button>
                  </span>
                  <FileChanges sport={sport} id={s.id} inUse={on} />
                </li>
              );
            })}
          </ul>
        )}
        {sets.filter((s) => !s.blend).length >= 2 && <BlendBuilder sets={sets.filter((s) => !s.blend)} sport={sport} />}
      </section>

      {Object.keys(app.overrides).length > 0 && (
        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className={H2}>Your Manual Changes</h2>
            <button onClick={() => app.set({ overrides: {} })} className="text-[13px] text-muted hover:text-neg">Clear All</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
            {Object.entries(app.overrides).map(([k, v]) => {
              const [pid, mk] = [k.slice(0, k.lastIndexOf(":")), k.slice(k.lastIndexOf(":") + 1)];
              const name = slate?.players[pid]?.name ?? pid;
              return <span key={k} className="flex items-center gap-1.5 rounded-lg bg-panel py-1.5 pl-3 pr-1.5"><span className="text-fg">{name}</span><span className="text-muted">{MARKET_BY_KEY[mk]?.label ?? mk}</span><b className="text-strong">{v}</b><button aria-label={`Remove change for ${name}`} onClick={() => app.setOverride(k, null)} className="px-1.5 text-muted hover:text-neg">×</button></span>;
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function BlendBuilder({ sets, sport }: { sets: ProjectionSet[]; sport: Sport }) {
  const app = useApp();
  const [w, setW] = useState<Record<string, number>>({});
  const [name, setName] = useState("Blend");
  const weight = (id: string) => w[id] ?? 50;
  const total = sets.reduce((a, s) => a + weight(s.id), 0);
  return (
    <details className="mt-4 rounded-xl bg-panel p-5">
      <summary className="cursor-pointer text-[15px] font-semibold text-strong">Blend Your Files</summary>
      <p className="mt-1 text-[13px] text-muted">Average two or more files. A player missing from one file uses the others.</p>
      <div className="mt-4 space-y-2">
        {sets.map((s) => (
          <label key={s.id} className="flex items-center gap-4 text-[13.5px]">
            <span className="w-28 shrink-0 truncate sm:w-56">{s.name}</span>
            <input type="range" min={0} max={100} value={weight(s.id)} onChange={(e) => setW({ ...w, [s.id]: +e.target.value })} className="min-w-0 flex-1 accent-[var(--color-fg)]" />
            <span className="w-11 text-right font-semibold tabular-nums">{total ? Math.round((weight(s.id) / total) * 100) : 0}%</span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <input aria-label="Blend name" value={name} onChange={(e) => setName(e.target.value)} className={cx(FIELD, "w-56")} />
        <button
          disabled={!total}
          onClick={() => {
            const id = `blend-${Date.now().toString(36)}`;
            app.upsertSet({ id, name: name || "Blend", sport, createdAt: new Date().toISOString(), rows: [], blend: sets.map((s) => ({ setId: s.id, weight: weight(s.id) / total })).filter((b) => b.weight > 0) });
            app.set({ activeSet: { ...app.activeSet, [sport]: id } });
            void pushSet(id);
          }}
          className={cx(PRIMARY, "disabled:opacity-50")}
        >
          Save and use
        </button>
      </div>
    </details>
  );
}

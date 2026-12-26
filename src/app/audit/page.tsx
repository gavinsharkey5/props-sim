"use client";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/store/app";
import { band, runAudit, summarize, type AuditLine, type MarketSummary } from "@/lib/audit";
import { auditPrompt } from "@/lib/auditPrompts";
import { cx } from "@/components/ui";
import { SortTh, oddsKey, useSort } from "@/components/sortable";
import { IUpload } from "@/components/icons";

interface SavedAudit { id: string; at: string; file: string; sport: string; lines: AuditLine[] }
const KEY = "propsim-audits";
const load = (): SavedAudit[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const save = (a: SavedAudit[]) => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 30))); } catch { /* storage full or blocked */ } };

const am = (v: number | null) => (v == null ? "—" : v > 0 ? `+${v}` : `${v}`);
const pts = (d: number) => `${d > 0 ? "+" : ""}${d.toFixed(1)}`;
const TONE = { ok: "text-pos", warn: "text-warn", bad: "text-neg", none: "text-dim" } as const;
const DOT = { ok: "bg-pos", warn: "bg-warn", bad: "bg-neg", none: "bg-line" } as const;

function PromptCard({ sport }: { sport: "NFL" | "NBA" }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const text = auditPrompt(sport);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setOpen(true); }
  };
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="font-semibold">{sport} Chrome prompt</div>
          <div className="text-xs text-muted">Same prompt every slate. Paste into Claude in Chrome on Unabated.</div>
        </div>
        <button onClick={copy} className={cx("h-9 shrink-0 rounded-lg px-4 text-sm font-semibold", copied ? "bg-pos/15 text-pos" : "bg-fg text-bg hover:opacity-90")}>
          {copied ? "Copied ✓" : "Copy prompt"}
        </button>
      </div>
      <button onClick={() => setOpen(!open)} className="mt-2 text-xs text-muted hover:text-fg">{open ? "Hide prompt" : "Show prompt"}</button>
      {open && <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-panel-2 p-3 text-xs leading-relaxed">{text}</pre>}
    </div>
  );
}

function Summary({ rows: raw, onPick, picked }: { rows: MarketSummary[]; onPick: (m: string | null) => void; picked: string | null }) {
  const BAND = { ok: 0, warn: 1, bad: 2, none: -1 } as const;
  const { sorted: rows, props } = useSort(raw, {
    market: (r) => r.market, n: (r) => r.n, avg: (r) => (r.n ? r.avg : null), worst: (r) => (r.n ? r.worst : null), same: (r) => (r.same == null ? null : r.same / r.n), status: (r) => (r.n ? BAND[band(r.worst)] : null),
  }, ["market"]);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-panel">
      <table className="w-full text-sm">
        <thead className="bg-panel-2 text-xs text-muted">
          <tr>
            <SortTh label="Market" {...props("market")} align="left" className="px-4 py-2 text-left font-medium" />
            <SortTh label="Lines" {...props("n")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Avg off" {...props("avg")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Worst" {...props("worst")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Same whole %" {...props("same")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Status" {...props("status")} className="px-3 py-2 text-center font-medium" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const b = r.n ? band(r.worst) : "none";
            return (
              <tr key={r.market} onClick={() => onPick(picked === r.market ? null : r.market)} className={cx("cursor-pointer border-t border-line hover:bg-panel-2/60", picked === r.market && "bg-panel-2")}>
                <td className="px-4 py-2.5 font-medium">{r.market}{r.skipped > 0 && <span className="ml-2 text-xs text-dim">{r.skipped} not priced</span>}</td>
                <td className="px-3 py-2.5 text-center tabular-nums">{r.n}</td>
                <td className="px-3 py-2.5 text-center tabular-nums">{r.n ? `${r.avg.toFixed(1)} pts` : "—"}</td>
                <td className={cx("px-3 py-2.5 text-center font-semibold tabular-nums", TONE[b])}>{r.n ? `${r.worst.toFixed(1)} pts` : "—"}</td>
                <td className="px-3 py-2.5 text-center tabular-nums text-muted" title={r.same == null ? "Unabated doesn't round this market" : "Lines equal to Unabated once ours is rounded to a whole percent"}>{r.same == null ? "—" : `${r.same} of ${r.n}`}</td>
                <td className="px-3 py-2.5 text-center"><span className={cx("inline-block h-2.5 w-2.5 rounded-full", DOT[b])} title={b === "ok" ? "Within 1 point" : b === "warn" ? "1–2 points off" : b === "bad" ? "More than 2 points off" : "Not priced"} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Lines({ lines: raw }: { lines: AuditLine[] }) {
  const { sorted: lines, props } = useSort(raw, {
    player: (l) => l.player, market: (l) => l.market, proj: (l) => l.proj, line: (l) => l.line, theirs: (l) => oddsKey(l.theirs), ours: (l) => oddsKey(l.ours), off: (l) => (l.diff == null ? null : Math.abs(l.diff)), same: (l) => (l.sameWhole == null ? null : Number(l.sameWhole)),
  }, ["player", "market", "proj"]);
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-panel-2 text-xs text-muted">
          <tr>
            <SortTh label="Player" {...props("player")} align="left" className="px-4 py-2 text-left font-medium" />
            <SortTh label="Market" {...props("market")} align="left" className="px-3 py-2 text-left font-medium" />
            <SortTh label="Projection" {...props("proj")} align="left" className="px-3 py-2 text-left font-medium" />
            <SortTh label="Line" {...props("line")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Unabated" {...props("theirs")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Ours" {...props("ours")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Off by" {...props("off")} className="px-3 py-2 text-center font-medium" />
            <SortTh label="Same whole %" {...props("same")} className="px-3 py-2 text-center font-medium" />
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const b = band(l.diff);
            return (
              <tr key={i} className="border-t border-line">
                <td className="px-4 py-2"><span className="font-medium">{l.player}</span> <span className="text-xs text-dim">{l.pos}{l.team && ` · ${l.team}`}</span></td>
                <td className="px-3 py-2 text-muted">{l.market}</td>
                <td className="px-3 py-2 text-xs text-muted">{l.proj || "—"}</td>
                <td className="px-3 py-2 text-center tabular-nums">o{l.line}</td>
                <td className="px-3 py-2 text-center tabular-nums">{am(l.theirs)}</td>
                <td className="px-3 py-2 text-center tabular-nums">{am(l.ours)}</td>
                <td className={cx("px-3 py-2 text-center font-semibold tabular-nums", TONE[b])}>{l.diff == null ? <span className="text-xs font-normal">{l.note}</span> : `${pts(l.diff)} pts`}</td>
                <td className="px-3 py-2 text-center text-muted">{l.sameWhole == null ? "—" : l.sameWhole ? "Yes" : "No"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function AuditPage() {
  const sim = useApp((s) => s.settings.sim);
  const [history, setHistory] = useState<SavedAudit[]>([]);
  const [current, setCurrent] = useState<SavedAudit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [market, setMarket] = useState<string | null>(null);
  const [onlyOff, setOnlyOff] = useState(true);
  useEffect(() => { const h = load(); setHistory(h); setCurrent(h[0] ?? null); }, []);

  const ingest = async (f: File) => {
    const res = runAudit(await f.text(), sim);
    if (res.error || !res.lines.length) { setError(res.error ?? "No lines with fair odds found in that file."); return; }
    setError(null);
    const a: SavedAudit = { id: `${Date.now()}`, at: new Date().toISOString(), file: f.name, sport: res.sport ?? "", lines: res.lines };
    const h = [a, ...history];
    setHistory(h); save(h); setCurrent(a); setMarket(null);
  };
  const remove = (id: string) => { const h = history.filter((x) => x.id !== id); setHistory(h); save(h); if (current?.id === id) setCurrent(h[0] ?? null); };

  const summary = useMemo(() => (current ? summarize(current.lines) : []), [current]);
  const shown = useMemo(() => {
    if (!current) return [];
    return current.lines
      .filter((l) => !market || l.market === market)
      .filter((l) => !onlyOff || l.diff == null || Math.abs(l.diff) > 1)
      .sort((a, b) => Math.abs(b.diff ?? -1) - Math.abs(a.diff ?? -1));
  }, [current, market, onlyOff]);
  const priced = current?.lines.filter((l) => l.diff != null) ?? [];
  const green = priced.filter((l) => Math.abs(l.diff!) <= 1).length;

  return (
    <div className="max-w-[1200px] space-y-6">
      <div>
        <h1 className="page-title text-xl font-bold">Audit</h1>
        <p className="mt-1 text-sm text-muted">Check that our fair odds match Unabated. Upload the same projections to both, run the Chrome prompt on Unabated, then drop its CSV here. Unabated rounds yardage and completions to a whole percent, so “Same whole %” shows whether we match once ours is rounded too.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <PromptCard sport="NFL" />
        <PromptCard sport="NBA" />
      </div>

      <label
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) ingest(f); }}
        className={cx("flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center", drag ? "border-pos bg-pos/5" : "border-line hover:border-muted")}
      >
        <IUpload className="h-6 w-6 text-muted" />
        <div className="font-semibold">Drop the Unabated CSV here</div>
        <div className="text-xs text-muted">or click to choose a file</div>
        <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) ingest(f); e.target.value = ""; }} />
      </label>
      {error && <div className="rounded-lg border border-neg/40 bg-neg/10 px-4 py-3 text-sm text-neg">{error}</div>}

      {current && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wider text-dim">{current.sport} · {new Date(current.at).toLocaleString()}</div>
              <div className="text-lg font-semibold">{current.file}</div>
            </div>
            <div className="flex items-center gap-4 text-sm">
              <span><span className="font-semibold text-pos">{green}</span> <span className="text-muted">of {priced.length} lines within 1 pt</span></span>
              <span className="flex items-center gap-3 text-xs text-muted">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-pos" />≤1</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-warn" />1–2</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-neg" />&gt;2 pts</span>
              </span>
            </div>
          </div>

          <Summary rows={summary} picked={market} onPick={setMarket} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-semibold">{market ?? "All markets"} <span className="text-sm font-normal text-muted">· {shown.length} lines</span>{market && <button onClick={() => setMarket(null)} className="ml-2 text-xs text-muted hover:text-fg">Show all</button>}</div>
            <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={onlyOff} onChange={(e) => setOnlyOff(e.target.checked)} /> Only lines more than 1 pt off</label>
          </div>
          {shown.length ? <Lines lines={shown} /> : <div className="rounded-xl border border-line bg-panel px-4 py-6 text-center text-sm text-muted">Every line here is within 1 point of Unabated.</div>}
        </section>
      )}

      {history.length > 0 && (
        <section className="space-y-2">
          <div className="font-semibold">History <span className="text-sm font-normal text-muted">· saved in this browser</span></div>
          <div className="overflow-hidden rounded-xl border border-line bg-panel">
            {history.map((h) => {
              const p = h.lines.filter((l) => l.diff != null);
              const worst = p.length ? Math.max(...p.map((l) => Math.abs(l.diff!))) : 0;
              const ok = p.filter((l) => Math.abs(l.diff!) <= 1).length;
              return (
                <div key={h.id} className={cx("flex items-center gap-4 border-t border-line px-4 py-2.5 text-sm first:border-t-0", current?.id === h.id && "bg-panel-2")}>
                  <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", DOT[band(worst)])} />
                  <button onClick={() => { setCurrent(h); setMarket(null); }} className="min-w-0 flex-1 truncate text-left font-medium hover:underline">{h.file}</button>
                  <span className="hidden text-xs text-muted sm:inline">{h.sport}</span>
                  <span className="text-xs text-muted">{new Date(h.at).toLocaleDateString()}</span>
                  <span className="whitespace-nowrap text-right text-xs tabular-nums text-muted">{ok}/{p.length} within 1 pt</span>
                  <button onClick={() => remove(h.id)} className="text-xs text-dim hover:text-neg">Delete</button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

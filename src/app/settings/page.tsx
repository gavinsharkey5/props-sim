"use client";
import { useState } from "react";
import { useApp, DEFAULT_SETTINGS, type FairSource } from "@/store/app";
import { COMBOS, STATS } from "@/lib/markets";
import { defaultStatSettings } from "@/lib/sim";
import { BOOKS, SPORTS, type Sport } from "@/lib/types";
import type { DistKind } from "@/lib/dist";
import { BookBadge, cx } from "@/components/ui";
import { changeLimits } from "@/lib/account/limits";
import { limitFor, withLimit } from "@/lib/betLimits";
import { LookOptions } from "@/components/shell/nav";

export default function SettingsPage() {
  const { settings, setSettings } = useApp();
  const limitsUnsaved = useApp((s) => !!s.limitsSync?.unsaved);
  const [sport, setSport] = useState<Sport>("NBA");
  const sim = settings.sim;
  const card = "rounded-xl border border-line bg-panel p-4";
  const input = "h-8 rounded-md border border-line bg-panel-2 px-2 text-sm";
  const setStat = (key: string, p: Partial<{ dist: DistKind; cv: number; minSd: number; disp: number | undefined; sdK: number | undefined; sdPow: number | undefined }>) =>
    setSettings({ sim: { ...sim, custom: true, stats: { ...sim.stats, [key]: { ...sim.stats[key], skew: undefined, ...p } } } }); // an edited row uses its own numbers

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="page-title text-xl font-bold">Settings</h1>

      <section className={card}>
        <h2 className="mb-1 font-semibold">Appearance</h2>
        <p className="mb-3 text-sm text-muted">Pick a look (colours). Also in the Appearance menu at the top.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div><div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Look</div><LookOptions /></div>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={!settings.hideNews} onChange={(e) => setSettings({ hideNews: !e.target.checked })} />
            Injury news bar at the top of the page
          </label>
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-3 font-semibold">Fair Odds Source</h2>
        <div className="flex flex-wrap gap-2">
          {([["proj", "My Projections"], ["sharp", "Sharp No-Vig"], ["blend", "Blend"]] as [FairSource, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setSettings({ fairSource: k })} className={cx("rounded-lg border px-3 py-2 text-sm", settings.fairSource === k ? "border-pos/50 bg-pos/10 text-pos" : "border-line text-muted")}>{l}</button>
          ))}
        </div>
        {settings.fairSource === "blend" && (
          <label className="mt-3 flex items-center gap-3 text-sm">
            <span className="text-muted">Projection Weight</span>
            <input type="range" min={0} max={100} value={Math.round(settings.projWeight * 100)} onChange={(ev) => setSettings({ projWeight: +ev.target.value / 100 })} className="flex-1 accent-green-500" />
            <span className="w-24 text-right">{Math.round(settings.projWeight * 100)}% / {100 - Math.round(settings.projWeight * 100)}% sharp</span>
          </label>
        )}
        <div className="mt-3">
          <div className="mb-1 text-xs text-muted">Sharp books (averaged no-vig at the same line)</div>
          <div className="flex flex-wrap gap-1.5">
            {BOOKS.map((b) => {
              const on = settings.sharpBooks.includes(b.key);
              return <button key={b.key} onClick={() => setSettings({ sharpBooks: on ? settings.sharpBooks.filter((x) => x !== b.key) : [...settings.sharpBooks, b.key] })} className={cx("rounded-md border px-2 py-1 text-xs", on ? "border-pos/50 bg-pos/10 text-pos" : "border-line text-muted")}><BookBadge book={b.key} size="xs" /></button>;
            })}
          </div>
        </div>
      </section>

      <section id="books" className={card}>
        <h2 className="mb-1 font-semibold">Books I Can Bet</h2>
        <p className="mb-3 text-xs text-dim">The Bet pages only count prices at these books.</p>
        <label className="mb-3 flex items-center gap-2 text-sm">
          <span>Your State</span>
          <input maxLength={2} placeholder="NJ" value={(settings.betState ?? "").toUpperCase()} onChange={(e) => setSettings({ betState: e.target.value.replace(/[^a-z]/gi, "").toLowerCase() || undefined })} className="h-8 w-14 rounded-md border border-line bg-panel-2 px-2 text-center font-semibold uppercase" />
          <span className="text-xs text-dim">BetMGM and BetRivers bet links open the bet in your state&apos;s app.</span>
        </label>
        <div className="flex flex-wrap gap-1.5">
          {BOOKS.map((b) => {
            const on = settings.myBooks.includes(b.key);
            return <button key={b.key} onClick={() => setSettings({ myBooks: on ? settings.myBooks.filter((x) => x !== b.key) : [...settings.myBooks, b.key] })} className={cx("rounded-md border px-2 py-1 text-xs", on ? "border-pos/50 bg-pos/10 text-pos" : "border-line text-muted")}><BookBadge book={b.key} size="xs" /></button>;
          })}
        </div>
      </section>

      <section id="limits" className={card}>
        <h2 className="mb-1 font-semibold">My Bet Limits</h2>
        <p className="mb-3 text-xs text-dim">The most each book lets you bet on one prop. Suggested stakes never go above it. Leave a box empty for no limit. {limitsUnsaved ? "Not saved to your login yet." : "Saved to your login, so it follows you to every device."}</p>
        <table className="text-sm">
          <thead className="text-[11px] uppercase text-muted"><tr><th className="pr-4 text-left">Book</th>{SPORTS.map((sp) => <th key={sp} className="px-1.5 pb-1">{sp}</th>)}</tr></thead>
          <tbody>
            {BOOKS.filter((b) => settings.myBooks.includes(b.key)).map((b) => (
              <tr key={b.key}>
                <td className="py-1 pr-4"><BookBadge book={b.key} size="xs" /></td>
                {SPORTS.map((sp) => (
                  <td key={sp} className="px-1.5 py-1">
                    <label className="flex h-8 items-center rounded-md border border-line bg-panel-2 px-1.5 text-muted">$
                      <input type="number" inputMode="decimal" min={0} placeholder="–" aria-label={`${b.name} ${sp} limit, in dollars`} value={limitFor(settings.betLimits, sp, b.key) ?? ""}
                        onChange={(ev) => changeLimits(withLimit(settings.betLimits, sp, b.key, ev.target.value === "" ? null : +ev.target.value))} className="w-11 bg-transparent text-right text-fg outline-none" />
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={card}>
        <h2 className="mb-3 font-semibold">Bet Sizing</h2>
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <div className="flex rounded-lg border border-line bg-panel-2 p-0.5 text-xs">
            {(["flat", "kelly"] as const).map((m) => (
              <button key={m} onClick={() => setSettings({ stakeMode: m })} className={cx("rounded-md px-3 py-1", settings.stakeMode === m ? "bg-bg text-fg" : "text-muted")}>{m === "flat" ? "Flat Stake" : "Kelly"}</button>
            ))}
          </div>
          {settings.stakeMode === "flat" && SPORTS.map((sp) => (
            <label key={sp} className="flex items-center gap-1.5">{sp} $
              <input type="number" className={cx(input, "w-20")} value={settings.flatStakes?.[sp] ?? 20} onChange={(ev) => setSettings({ flatStakes: { ...settings.flatStakes, [sp]: +ev.target.value || 0 } })} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">Bankroll $ <input type="number" className={cx(input, "w-28")} value={settings.bankroll} onChange={(ev) => setSettings({ bankroll: +ev.target.value || 0 })} /></label>
          <label className="flex items-center gap-2">Kelly fraction
            <select className={input} value={settings.kellyFraction} onChange={(ev) => setSettings({ kellyFraction: +ev.target.value })}>
              {[1, 0.5, 0.33, 0.25, 0.1].map((k) => <option key={k} value={k}>{k === 1 ? "Full" : `${k}×`}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">Odds format
            <select className={input} value={settings.oddsFormat} onChange={(ev) => setSettings({ oddsFormat: ev.target.value as typeof settings.oddsFormat })}>
              <option value="american">American</option><option value="decimal">Decimal</option><option value="implied">Implied %</option>
            </select>
          </label>
        </div>
      </section>

      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">Simulation</h2>
          <label className="flex items-center gap-2 text-sm">Combo correlation
            <input type="number" step={0.05} min={0} max={0.9} className={cx(input, "w-20")} value={sim.correlation} onChange={(ev) => setSettings({ sim: { ...sim, custom: true, correlation: Math.min(0.9, Math.max(0, +ev.target.value)) } })} />
          </label>
          <label className="flex items-center gap-2 text-sm">Monte Carlo runs
            <select className={input} value={sim.mcRuns} onChange={(ev) => setSettings({ sim: { ...sim, custom: true, mcRuns: +ev.target.value } })}>
              {[2000, 5000, 10000, 25000].map((n) => <option key={n} value={n}>{n.toLocaleString()}</option>)}
            </select>
          </label>
          <span className={cx("ml-auto rounded-md px-2 py-1 text-xs font-semibold", sim.custom ? "bg-warn/15 text-warn" : "bg-pos/15 text-pos")}>{sim.custom ? "Custom shapes (not Unabated)" : "✓ Unabated-matched shapes"}</span>
          <button onClick={() => setSettings({ sim: { ...DEFAULT_SETTINGS.sim, stats: defaultStatSettings(), custom: false } })} className="text-xs text-muted hover:text-fg">Reset to Unabated Shapes</button>
        </div>
        <div className="mb-2 flex rounded-lg border border-line bg-panel-2 p-0.5 text-xs" style={{ width: "fit-content" }}>
          {SPORTS.map((s) => <button key={s} onClick={() => setSport(s)} className={cx("rounded-md px-3 py-1", sport === s ? "bg-bg text-fg" : "text-muted")}>{s}</button>)}
        </div>
        <p className="mb-2 text-xs text-dim">Spread: if Var ÷ mean is set, variance = that × projection (NBA points 2.1, threes 1.2 and NFL completions 1.45 are fitted to Unabated&apos;s fair odds); NFL yardage uses SD = K × projection^p, also fitted to Unabated; otherwise std dev = max(min SD, CV × projection). A std-dev column in your upload overrides both. Poisson ignores SD; with a supplied SD larger than √mean it switches to Negative Binomial.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase text-muted"><tr><th className="py-1 text-left">Stat</th><th className="text-left">Distribution</th><th className="text-left">Var ÷ mean</th><th className="text-left">CV (sd ÷ mean)</th><th className="text-left">Min SD</th></tr></thead>
            <tbody>
              {[...STATS[sport], ...COMBOS[sport]].map((st) => {
                const key = `${sport}:${st.key}`;
                const v = sim.stats[key];
                return (
                  <tr key={key} className="border-t border-line/60">
                    <td className="py-1.5">{st.label}</td>
                    <td><select className={input} value={v.dist} onChange={(ev) => setStat(key, { dist: ev.target.value as DistKind })}>{["normal", "gamma", "poisson", "negbin"].map((d) => <option key={d} value={d}>{d === "negbin" ? "Negative Binomial" : d[0].toUpperCase() + d.slice(1)}</option>)}</select></td>
                    <td><input type="number" step={0.05} placeholder="—" className={cx(input, "w-20")} value={v.disp ?? ""} disabled={v.dist === "poisson"} onChange={(ev) => setStat(key, { disp: ev.target.value === "" ? undefined : +ev.target.value })} title="If set, variance = this × projection (overrides CV / Min SD)" /></td>
                    {v.sdK != null && v.disp == null && v.dist !== "poisson" ? (
                      <td colSpan={2} className="text-xs text-muted" title="Fitted to Unabated fair odds">
                        SD = {v.sdK} × proj^{v.sdPow} <button className="ml-2 text-accent underline" onClick={() => setStat(key, { sdK: undefined, sdPow: undefined })}>Use CV Instead</button>
                      </td>
                    ) : (
                      <>
                        <td><input type="number" step={0.01} className={cx(input, "w-24")} value={v.cv} disabled={v.dist === "poisson" || v.disp != null} onChange={(ev) => setStat(key, { cv: +ev.target.value })} /></td>
                        <td><input type="number" step={0.5} className={cx(input, "w-24")} value={v.minSd} disabled={v.dist === "poisson" || v.disp != null} onChange={(ev) => setStat(key, { minSd: +ev.target.value })} /></td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

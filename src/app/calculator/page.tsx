"use client";
import { useState } from "react";
import { useApp } from "@/store/app";
import { americanToDecimal, americanToProb, edgeFromOdds, formatOdds, probToAmerican } from "@/lib/odds";
import { cx } from "@/components/ui";

/** American odds typed by hand: "+300", "300", "-120". Valid only at ±100 or beyond. */
const parseAm = (s: string): number | null => {
  const n = Number(s.replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) && Math.abs(n) >= 100 ? n : null;
};
/** Probability typed as 0.49, 49 or 49%. */
const parseProb = (s: string): number | null => {
  const t = s.trim();
  if (!t) return null;
  let n = Number(t.replace("%", ""));
  if (!Number.isFinite(n)) return null;
  if (t.endsWith("%") || n > 1) n /= 100;
  return n > 0 && n < 1 ? n : null;
};
const money = (x: number) => `$${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;
const signedPct = (x: number) => `${x > 0 ? "+" : ""}${pct(x)}`;

function Field({ label, value, onChange, hint, prefix }: { label: string; value: string; onChange: (v: string) => void; hint?: string; prefix?: string }) {
  return (
    <label className="block">
      <span className="text-[12.5px] font-medium text-muted">{label}</span>
      <span className="mt-1.5 flex h-12 items-center rounded-lg border border-line bg-panel-2/60 px-3 focus-within:border-pos/60">
        {prefix && <span className="mr-1 text-[17px] text-dim">{prefix}</span>}
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="w-full min-w-0 bg-transparent text-[20px] font-semibold tabular-nums text-strong outline-none" />
      </span>
      {hint && <span className="mt-1 block text-[11.5px] text-dim">{hint}</span>}
    </label>
  );
}

function Out({ label, value, cls, big }: { label: string; value: string; cls?: string; big?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-[13px] text-dim">{label}</span>
      <span className={cx("font-semibold tabular-nums", big ? "text-[28px] leading-tight" : "text-[15px]", cls ?? "text-fg")}>{value}</span>
    </div>
  );
}

function Card({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <h2 className="text-[15px] font-semibold text-strong">{title}</h2>
      <p className="mb-4 mt-0.5 text-[12.5px] text-muted">{sub}</p>
      {children}
    </section>
  );
}

export default function Calculator() {
  const sport = useApp((s) => s.sport);
  const unit = useApp((s) => s.settings.flatStakes?.[s.sport] ?? 20);
  const floor = useApp((s) => s.edgePrefs.threshold);

  const [book, setBook] = useState("300");
  const [fair, setFair] = useState("229");
  const [prob, setProb] = useState("0.49");
  const [stake, setStake] = useState(String(unit));
  const [odds, setOdds] = useState("104");

  const b = parseAm(book);
  const f = parseAm(fair);
  const edge = b != null && f != null ? edgeFromOdds(b, f) : null;
  const good = edge != null && edge >= floor / 100;
  const p = parseProb(prob);
  const s = Number(stake);
  const o = parseAm(odds);
  const win = o != null && s > 0 ? s * (americanToDecimal(o) - 1) : null;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <div>
        <h1 className="page-title text-xl font-bold">Calculator</h1>
        <p className="mt-0.5 text-[13px] text-muted">The same math the site uses for {sport} and every sport: edge = fair win % × book decimal odds − 1.</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Edge" sub="A book price against your fair (projected) odds.">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Odds at sportsbook" value={book} onChange={setBook} hint="e.g. +300 or -120" />
            <Field label="Fair odds" value={fair} onChange={setFair} hint="ETR or model implied" />
          </div>
          <div className={cx("mt-4 rounded-lg px-4 py-3", edge == null ? "bg-panel-2/50" : good ? "bg-pos/15" : edge > 0 ? "bg-panel-2/60" : "bg-neg/10")}>
            <Out label="Edge" big value={edge == null ? "—" : signedPct(edge)} cls={edge == null ? "text-dim" : good ? "text-pos" : edge > 0 ? "text-strong" : "text-neg"} />
            {edge != null && <div className="text-right text-[11.5px] text-dim">{good ? `At or above your ${floor}% floor` : `Below your ${floor}% floor`}</div>}
          </div>
          <div className="mt-3 border-t border-line pt-2">
            <Out label="Fair win %" value={f != null ? pct(americanToProb(f), 1) : "—"} />
            <Out label="Book implied %" value={b != null ? pct(americanToProb(b), 1) : "—"} />
            <Out label={`EV on 1u ($${unit})`} value={edge != null ? `${edge >= 0 ? "+" : "-"}${money(Math.abs(edge * unit))}` : "—"} cls={edge != null && edge > 0 ? "text-pos" : undefined} />
          </div>
        </Card>

        <Card title="Probability → Odds" sub="Turn a win % into fair American odds.">
          <Field label="Win probability" value={prob} onChange={setProb} hint="0.49, 49 or 49%" />
          <div className="mt-4 rounded-lg bg-panel-2/50 px-4 py-3">
            <Out label="Fair odds" big value={p != null ? formatOdds(probToAmerican(p)) : "—"} cls={p != null ? "text-strong" : "text-dim"} />
          </div>
          <div className="mt-3 border-t border-line pt-2">
            <Out label="Exact" value={p != null ? `${probToAmerican(p) > 0 ? "+" : ""}${probToAmerican(p).toFixed(2)}` : "—"} />
            <Out label="Decimal" value={p != null ? (1 / p).toFixed(3) : "—"} />
          </div>
        </Card>

        <Card title="Payout" sub="What a bet pays at American odds.">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount wagered" value={stake} onChange={setStake} prefix="$" />
            <Field label="Odds" value={odds} onChange={setOdds} hint="+104 or -120" />
          </div>
          <div className="mt-4 rounded-lg bg-panel-2/50 px-4 py-3">
            <Out label="To win" big value={win != null ? money(win) : "—"} cls={win != null ? "text-strong" : "text-dim"} />
          </div>
          <div className="mt-3 border-t border-line pt-2">
            <Out label="Total return" value={win != null ? money(win + s) : "—"} />
            <Out label="Break-even win %" value={o != null ? pct(americanToProb(o), 1) : "—"} />
          </div>
        </Card>
      </div>
    </div>
  );
}

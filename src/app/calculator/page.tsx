"use client";
import { useState } from "react";
import { useApp } from "@/store/app";
import { americanToDecimal, americanToProb, edgeFromOdds, formatOdds, probToAmerican } from "@/lib/odds";
import { TINTS, cx } from "@/components/ui";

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

const BOX = "mt-1.5 flex h-12 items-center rounded-lg border border-line bg-bg focus-within:border-muted";
const INPUT = "h-full w-full min-w-0 bg-transparent text-[20px] font-semibold tabular-nums text-strong outline-none";
const HINT = "mt-1.5 block min-h-[18px] text-[12px] text-dim";

function Field({ label, value, onChange, hint, prefix }: { label: string; value: string; onChange: (v: string) => void; hint?: string; prefix?: string }) {
  return (
    <label className="block min-w-0">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={cx(BOX, "px-3")}>
        {prefix && <span className="mr-1 text-[18px] text-dim">{prefix}</span>}
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} />
      </span>
      <span className={HINT}>{hint}</span>
    </label>
  );
}

/** American odds with a tappable sign, because phone number pads have no minus key. Typing or pasting a sign works too. */
function OddsField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const minus = value.startsWith("-");
  const digits = value.replace(/^[+-]/, "");
  const type = (v: string) => {
    const t = v.trim().replace("−", "-");
    onChange(/^[+-]/.test(t) ? t : (minus ? "-" : "") + t);
  };
  return (
    <div className="min-w-0">
      <span className="text-[13px] text-muted">{label}</span>
      <div className={BOX}>
        <button
          type="button"
          aria-label={`${label}: ${minus ? "minus" : "plus"}, switch sign`}
          title="Switch between + and −"
          onClick={() => onChange((minus ? "" : "-") + digits)}
          className="ml-1.5 grid h-9 w-9 shrink-0 place-items-center rounded-md bg-panel-2 text-[18px] font-semibold text-fg hover:bg-line"
        >
          {minus ? "−" : "+"}
        </button>
        <input aria-label={label} inputMode="decimal" value={digits} onChange={(e) => type(e.target.value)} className={cx(INPUT, "px-2.5")} />
      </div>
      <span className={HINT}>{hint}</span>
    </div>
  );
}

function Out({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line py-2.5">
      <span className="text-[13.5px] text-muted">{label}</span>
      <span className={cx("text-[15px] font-semibold tabular-nums", cls ?? "text-fg")}>{value}</span>
    </div>
  );
}

/** The answer each card is for. */
function Result({ label, value, cls, note, chip }: { label: string; value: string; cls: string; note?: string; chip?: boolean }) {
  return (
    <div className="mb-4 mt-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cx("w-fit rounded-lg text-[40px] font-bold leading-tight tracking-[-0.03em] tabular-nums", chip && "-mx-2.5 px-2.5", cls)}>{value}</div>
      <div className="mt-1 min-h-5 text-[13px] text-dim">{note}</div>
    </div>
  );
}

function Card({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-panel p-5 pb-3">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-strong">{title}</h2>
      <p className="mb-5 mt-0.5 text-[13px] text-muted">{sub}</p>
      {children}
    </section>
  );
}

export default function Calculator() {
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
  // Green at the floor, light green from halfway there, yellow below that, red once the bet loses money.
  const tint = edge == null ? "text-dim" : TINTS[good && edge > 0 ? 0 : edge > 0 && edge >= floor / 200 ? 1 : edge >= 0 ? 2 : edge > -0.1 ? 3 : 4];
  const p = parseProb(prob);
  const s = Number(stake);
  const o = parseAm(odds);
  const win = o != null && s > 0 ? s * (americanToDecimal(o) - 1) : null;

  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">Calculator</h1>
      <p className="mt-1 text-[14px] text-muted">The same math the site uses for every sport. Edge = fair win % × book decimal odds − 1.</p>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card title="Edge" sub="A book's price against your fair odds">
          <div className="grid grid-cols-2 gap-3">
            <OddsField label="Sportsbook odds" value={book} onChange={setBook} />
            <OddsField label="Fair odds" value={fair} onChange={setFair} hint="ETR or model implied" />
          </div>
          <Result
            label="Edge"
            value={edge == null ? "—" : signedPct(edge)}
            cls={tint} chip={edge != null}
            note={edge == null ? "Enter odds of 100 or more on both" : good ? `At or above your ${floor}% floor` : `Below your ${floor}% floor`}
          />
          <Out label={`Expected profit on 1u ($${unit})`} value={edge != null ? `${edge >= 0 ? "+" : "-"}${money(Math.abs(edge * unit))}` : "—"} cls={edge != null && edge > 0 ? "text-pos" : edge != null && edge < 0 ? "text-neg" : undefined} />
          <Out label="Fair win %" value={f != null ? pct(americanToProb(f), 1) : "—"} />
          <Out label="Book implied %" value={b != null ? pct(americanToProb(b), 1) : "—"} />
        </Card>

        <Card title="Win % to odds" sub="Turn a win % into fair American odds">
          <Field label="Win probability" value={prob} onChange={setProb} hint="0.49, 49 or 49%" />
          <Result label="Fair odds" value={p != null ? formatOdds(probToAmerican(p)) : "—"} cls={p != null ? "text-strong" : "text-dim"} />
          <Out label="Exact" value={p != null ? `${probToAmerican(p) > 0 ? "+" : ""}${probToAmerican(p).toFixed(2)}` : "—"} />
          <Out label="Decimal" value={p != null ? (1 / p).toFixed(3) : "—"} />
        </Card>

        <Card title="Payout" sub="What a bet pays at American odds">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount wagered" value={stake} onChange={setStake} prefix="$" />
            <OddsField label="Odds" value={odds} onChange={setOdds} />
          </div>
          <Result label="To win" value={win != null ? money(win) : "—"} cls={win != null ? "text-strong" : "text-dim"} />
          <Out label="Total return" value={win != null ? money(win + s) : "—"} />
          <Out label="Break-even win %" value={o != null ? pct(americanToProb(o), 1) : "—"} />
        </Card>
      </div>
    </div>
  );
}

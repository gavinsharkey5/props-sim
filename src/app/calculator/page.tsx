"use client";
import { useState } from "react";
import { useApp } from "@/store/app";
import { americanToDecimal, americanToProb, edgeFromOdds, formatOdds, probToAmerican } from "@/lib/odds";
import { OddsField } from "@/components/OddsField";
import { BookBadge, cx, edgeTint } from "@/components/ui";
import { exchangePayout, parseContractPrice, parsePrice, predictionPayout, TAKER_FEE, writePrice, type OddsExchange, type PredictionMarket, type PriceFormat } from "@/lib/predictionFees";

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

function Field({ label, value, onChange, hint, prefix, suffix }: { label: string; value: string; onChange: (v: string) => void; hint?: React.ReactNode; prefix?: string; suffix?: string }) {
  return (
    <label className="block min-w-0">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={cx(BOX, "px-3")}>
        {prefix && <span className="mr-1 text-[18px] text-dim">{prefix}</span>}
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} />
        {suffix && <span className="ml-1 text-[18px] text-dim">{suffix}</span>}
      </span>
      <span className={HINT}>{hint}</span>
    </label>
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

function Card({ title, sub, action, children }: { title: string; sub: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-panel p-5 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-strong">{title}</h2>
        {action && <div className="-my-1">{action}</div>}
      </div>
      <p className="mb-5 mt-0.5 text-[13px] text-muted">{sub}</p>
      {children}
    </section>
  );
}

const FORMATS: [PriceFormat, string, string][] = [["percent", "%", "Percent"], ["decimal", "0.00", "Decimal"], ["american", "+/−", "American odds"]];

/** A price typed the way the exchange shows it. Switching format rewrites the number. */
function PriceField({ value, fmt, onChange }: { value: string; fmt: PriceFormat; onChange: (v: string, f: PriceFormat) => void }) {
  const pick = (f: PriceFormat) => {
    const dec = parsePrice(value, fmt);
    if (f !== fmt) onChange(dec != null ? writePrice(dec, f) : "", f);
  };
  return (
    <div className="min-w-0">
      {fmt === "american" ? <OddsField label="Price" value={value} onChange={(v) => onChange(v, fmt)} />
        : <Field label="Price" value={value} onChange={(v) => onChange(v, fmt)} suffix={fmt === "percent" ? "%" : undefined} />}
      <div role="group" aria-label="Price format" className="-mb-2.5 -mt-[18px] flex gap-1">
        {FORMATS.map(([f, l, name]) => (
          <button key={f} type="button" aria-pressed={fmt === f} aria-label={name} title={name} onClick={() => pick(f)}
            className={cx("h-7 min-w-8 rounded-md px-2 text-[12px] tabular-nums", fmt === f ? "bg-panel-2 font-semibold text-strong" : "text-muted hover:text-fg")}>{l}</button>
        ))}
      </div>
    </div>
  );
}

type Venue = "book" | PredictionMarket | OddsExchange;
const VENUES: [Venue, string][] = [["book", "Sportsbook"], ["kalshi", "Kalshi"], ["polymarket", "Polymarket"], ["novig", "Novig"], ["prophetx", "ProphetX"]];

function PayoutCard({ unit }: { unit: number }) {
  const [venue, setVenue] = useState<Venue>("book");
  const [stake, setStake] = useState(String(unit));
  const [odds, setOdds] = useState("104");
  const [price, setPrice] = useState("49");
  const [quote, setQuote] = useState<{ v: string; f: PriceFormat }>({ v: "49", f: "percent" }); // Novig and ProphetX
  const s = Number(stake);

  const toggle = (
    <div role="group" aria-label="Where you're betting" className="flex h-8 rounded-lg border border-line bg-bg p-0.5 text-muted">
      {VENUES.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={venue === k} aria-label={l} title={l} onClick={() => setVenue(k)}
          className={cx("flex items-center rounded-md text-[13px]", k === "book" ? "px-2.5" : "px-2", venue === k ? "bg-panel-2 font-semibold text-strong" : "hover:text-fg")}>
          {k === "book" ? l : <BookBadge book={k} size="md" iconOnly />}
        </button>
      ))}
    </div>
  );

  if (venue === "book") {
    const o = parseAm(odds);
    const win = o != null && s > 0 ? s * (americanToDecimal(o) - 1) : null;
    return (
      <Card title="Payout" sub="What a bet pays at American odds" action={toggle}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount Wagered" value={stake} onChange={setStake} prefix="$" />
          <OddsField label="Odds" value={odds} onChange={setOdds} />
        </div>
        <Result label="To Win" value={win != null ? money(win) : "—"} cls={win != null ? "text-strong" : "text-dim"} />
        <Out label="Total Return" value={win != null ? money(win + s) : "—"} />
        <Out label="Break-Even Win %" value={o != null ? pct(americanToProb(o), 1) : "—"} />
      </Card>
    );
  }

  const name = VENUES.find(([k]) => k === venue)![1];

  if (venue === "novig" || venue === "prophetx") {
    const dec = parsePrice(quote.v, quote.f);
    const r = dec != null ? exchangePayout(venue, s, dec) : null;
    const even = r ? s / (s + r.win) : null;
    return (
      <Card title="Payout" sub={`What a ${name} bet pays`} action={toggle}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={venue === "novig" ? "Amount to Spend" : "Amount Wagered"} value={stake} onChange={setStake} prefix="$" hint={venue === "novig" ? "Fee included" : undefined} />
          <PriceField value={quote.v} fmt={quote.f} onChange={(v, f) => setQuote({ v, f })} />
        </div>
        <Result label="To Win" value={r ? money(r.win) : "—"} cls={r ? "text-strong" : "text-dim"} note={r ? "After the fee" : dec == null ? "Enter a price" : "Enter an amount"} />
        <Out label={venue === "novig" ? "Novig Fee (Pregame)" : "ProphetX Fee (2% of Winnings)"} value={r ? money(r.fee) : "—"} />
        <Out label="Total Return" value={r ? money(s + r.win) : "—"} />
        <Out label="Break-Even Win %" value={even != null ? pct(even, 1) : "—"} />
        <Out label="Odds after Fee" value={even != null ? formatOdds(probToAmerican(even)) : "—"} />
      </Card>
    );
  }

  const c = parseContractPrice(price);
  const r = c != null ? predictionPayout(venue, s, c) : null;
  const even = r ? r.cost / r.contracts : null; // each winning contract pays $1
  const note = r ? `${r.contracts.toLocaleString("en-US")} contract${r.contracts === 1 ? "" : "s"}, after the fee`
    : c == null ? "Enter a price from 1¢ to 99¢" : s > 0 ? "Not enough for one contract" : "Enter an amount";
  return (
    <Card title="Payout" sub={`What ${name} contracts pay`} action={toggle}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount to Spend" value={stake} onChange={setStake} prefix="$" hint="Fee included" />
        <Field label="Contract Price" value={price} onChange={setPrice} suffix="¢" hint="49 or 0.49" />
      </div>
      <Result label="To Win" value={r ? money(r.win) : "—"} cls={r ? "text-strong" : "text-dim"} note={note} />
      <Out label={`${name} Fee (${TAKER_FEE[venue]} Rate)`} value={r ? money(r.fee) : "—"} />
      <Out label="Total Cost" value={r ? money(r.cost) : "—"} />
      <Out label="Total Return" value={r ? money(r.contracts) : "—"} />
      <Out label="Break-Even Win %" value={even != null ? pct(even, 1) : "—"} />
      <Out label="Odds after Fee" value={even != null && even < 1 ? formatOdds(probToAmerican(even)) : "—"} />
    </Card>
  );
}

export default function Calculator() {
  const unit = useApp((s) => s.settings.flatStakes?.[s.sport] ?? 20);
  const floor = useApp((s) => s.edgePrefs.threshold);

  const [book, setBook] = useState("300");
  const [fair, setFair] = useState("229");
  const [prob, setProb] = useState("0.49");

  const b = parseAm(book);
  const f = parseAm(fair);
  const edge = b != null && f != null ? edgeFromOdds(b, f) : null;
  const good = edge != null && edge >= floor / 100;
  const tint = edgeTint(edge, floor);
  const p = parseProb(prob);

  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">Calculator</h1>
      <p className="mt-1 text-[14px] text-muted">Edge = fair win % × book decimal odds − 1</p>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card title="Edge" sub="A book's price against your fair odds">
          <div className="grid grid-cols-2 gap-3">
            <OddsField label="Sportsbook Odds" value={book} onChange={setBook} />
            <OddsField label="Fair Odds" value={fair} onChange={setFair} hint="ETR or model implied" />
          </div>
          <Result
            label="Edge"
            value={edge == null ? "—" : signedPct(edge)}
            cls={tint} chip={edge != null}
            note={edge == null ? "Enter odds of 100 or more on both" : good ? `At or above your ${floor}% floor` : `Below your ${floor}% floor`}
          />
          <Out label={`Expected Profit on 1u ($${unit})`} value={edge != null ? `${edge >= 0 ? "+" : "-"}${money(Math.abs(edge * unit))}` : "—"} cls={edge != null && edge > 0 ? "text-pos" : edge != null && edge < 0 ? "text-neg" : undefined} />
          <Out label="Fair Win %" value={f != null ? pct(americanToProb(f), 1) : "—"} />
          <Out label="Book Implied %" value={b != null ? pct(americanToProb(b), 1) : "—"} />
        </Card>

        <Card title="Win % to Odds" sub="Turn a win % into fair American odds">
          <Field label="Win Probability" value={prob} onChange={setProb} hint="0.49, 49 or 49%" />
          <Result label="Fair Odds" value={p != null ? formatOdds(probToAmerican(p)) : "—"} cls={p != null ? "text-strong" : "text-dim"} />
          <Out label="Exact" value={p != null ? `${probToAmerican(p) > 0 ? "+" : ""}${probToAmerican(p).toFixed(2)}` : "—"} />
          <Out label="Decimal" value={p != null ? (1 / p).toFixed(3) : "—"} />
        </Card>

        <PayoutCard unit={unit} />
      </div>
    </div>
  );
}

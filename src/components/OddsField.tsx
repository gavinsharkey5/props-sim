"use client";
import { cx } from "./ui";

/** American odds with a tappable sign, because phone number pads have no minus key. Typing or pasting a sign works too. */
export function OddsField({ label, name = label, value, onChange, hint, compact }: { label: string; name?: string; value: string; onChange: (v: string) => void; hint?: string; compact?: boolean }) {
  const minus = value.startsWith("-");
  const digits = value.replace(/^[+-]/, "");
  const type = (v: string) => {
    const t = v.trim().replace("−", "-");
    onChange(/^[+-]/.test(t) ? t : (minus ? "-" : "") + t);
  };
  return (
    <div className="min-w-0">
      <span className="text-[13px] text-muted">{label}</span>
      <div className={cx("mt-1.5 flex items-center rounded-lg border border-line bg-bg focus-within:border-muted", compact ? "h-10" : "h-12")}>
        <button
          type="button"
          aria-label={`${name}: ${minus ? "minus" : "plus"}, switch sign`}
          title="Switch between + and −"
          onClick={() => onChange((minus ? "" : "-") + digits)}
          className={cx("grid shrink-0 place-items-center rounded-md bg-panel-2 font-semibold text-fg hover:bg-line", compact ? "ml-1 h-8 w-8 text-[16px]" : "ml-1.5 h-9 w-9 text-[18px]")}
        >
          {minus ? "−" : "+"}
        </button>
        <input aria-label={name} inputMode="decimal" value={digits} onChange={(e) => type(e.target.value)}
          className={cx("h-full w-full min-w-0 bg-transparent px-2.5 font-semibold tabular-nums text-strong outline-none", compact ? "text-[16px]" : "text-[20px]")} />
      </div>
      {!compact && <span className="mt-1.5 block min-h-[18px] text-[12px] text-dim">{hint}</span>}
    </div>
  );
}

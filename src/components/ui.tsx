"use client";
import { fullMoney, shortMoney } from "@/lib/bookPrice";
import { formatOdds, formatPct, type OddsFormat } from "@/lib/odds";
import { BOOK_BY_KEY, type Team } from "@/lib/types";
import { useState } from "react";
import type { Hit } from "@/lib/evaluate";
import { useApp } from "@/store/app";
import { IChevron, IStar } from "./icons";

export function cx(...a: (string | false | null | undefined | 0)[]) {
  return a.filter(Boolean).join(" ");
}

export function TeamLogo({ team, size = 20 }: { team?: Team; size?: number }) {
  const dark = useApp((s) => s.settings.theme !== "daylight");
  const [bad, setBad] = useState<string[]>([]); // files that didn't load
  if (!team) return null;
  // ESPN has versions for dark backgrounds, where logos like the Giants' would disappear
  const src = [dark && team.logo?.replace("/500/", "/500-dark/"), team.logo].find((u) => u && !bad.includes(u));
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} onError={() => setBad((b) => [...b, src])} />;
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, background: team.color, fontSize: Math.max(7, size * 0.32) }}
      title={team.name}
    >
      {team.abbr.slice(0, 4)}
    </span>
  );
}

const DEPTH = { 1: ["S", "Starter", "bg-fuchsia-600"], 2: ["2", "2nd string", "bg-sky-600"], 3: ["3", "3rd string or lower", "bg-orange-600"] } as const;
/** Where a player is on the depth chart: purple S for a starter, blue 2 or orange 3 for a backup who's playing. */
export function DepthBadge({ n, small }: { n?: 1 | 2 | 3; small?: boolean }) {
  if (!n) return null;
  const [text, label, bg] = DEPTH[n];
  return <span role="img" aria-label={label} title={label} className={cx("grid shrink-0 place-items-center rounded-full font-extrabold leading-none text-white", bg, small ? "h-3 w-3 text-[8px]" : "h-3.5 w-3.5 text-[9px]")}>{text}</span>;
}
export const StarterBadge = () => <DepthBadge n={1} />;
/** The gold star beside one of your star players. */
export const StarMark = ({ small }: { small?: boolean }) => <span role="img" aria-label="Star" title="Your star list" className="shrink-0 text-warn"><IStar filled className={small ? "h-3 w-3" : "h-3.5 w-3.5"} /></span>;

/** A team's logo standing in for its name in text: hover and screen readers get the name. */
export function TeamMark({ team, size = 18, className }: { team?: Team; size?: number; className?: string }) {
  if (!team) return null;
  return <span role="img" aria-label={team.name} title={team.name} className={cx("inline-flex shrink-0 align-middle", className)}><TeamLogo team={team} size={size} /></span>;
}

/** "[logo] @ [logo]", away team first. */
export function GameMark({ away, home, size = 16, roomy }: { away?: Team; home?: Team; size?: number; roomy?: boolean }) {
  return <span className={cx("inline-flex items-center whitespace-nowrap align-middle", roomy ? "gap-2.5" : "gap-1")}><TeamMark team={away} size={size} /><span className="font-normal text-dim">@</span><TeamMark team={home} size={size} /></span>;
}

/** ESPN headshots are all 600x436 with the head in the same spot. This is the square around the face, in those pixels. */
const FACE = { w: 600, h: 436, top: 22, side: 316, centerX: 297 };
/** The same photo resized by ESPN, so the browser doesn't have to shrink a 600px file to a tiny circle. */
const espnSized = (src: string, h: number) => {
  const { pathname } = new URL(src);
  return `https://a.espncdn.com/combiner/i?img=${pathname}&w=${Math.round((h * FACE.w) / FACE.h)}&h=${Math.round(h)}`;
};

/** A round photo zoomed in on the face, or the player's initials when there is no photo. */
export function Headshot({ name, color, size = 36, src }: { name: string; color?: string; size?: number; src?: string }) {
  const [bad, setBad] = useState(false);
  if (src && !bad && /^https:\/\/a\.espncdn\.com\/i\/headshots\/.+\/full\//.test(src)) {
    const k = size / FACE.side;
    const h = FACE.h * k;
    return (
      <span className="relative block shrink-0 overflow-hidden rounded-full bg-line" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={espnSized(src, h * 2)} srcSet={[1, 2, 3].map((x) => `${espnSized(src, h * x)} ${x}x`).join(", ")} alt="" className="absolute max-w-none"
          style={{ width: FACE.w * k, height: h, left: size / 2 - FACE.centerX * k, top: -FACE.top * k }} onError={() => setBad(true)} />
      </span>
    );
  }
  if (src && !bad) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className="shrink-0 overflow-hidden rounded-full bg-line object-cover" style={{ width: size, height: size }} onError={() => setBad(true)} />;
  }
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-line-2 font-semibold text-fg"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${color ?? "#334"}55, var(--color-panel-2))`, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}

export function hitColor(rate: number | null | undefined) {
  if (rate == null) return "text-dim";
  if (rate >= 0.6) return "text-pos";
  if (rate < 0.4) return "text-neg";
  return "text-fg";
}
export function hitBg(rate: number | null | undefined) {
  if (rate == null) return "";
  if (rate >= 0.6) return "bg-pos-soft";
  if (rate < 0.4) return "bg-neg-soft";
  return "bg-panel-2";
}

export function HitCell({ h }: { h: Hit }) {
  if (h.rate == null) return <span className="text-dim">—</span>;
  return (
    <span className={cx("inline-flex min-w-12 flex-col items-center rounded-md px-1.5 py-0.5", hitBg(h.rate))}>
      <span className={cx("text-sm font-semibold", hitColor(h.rate))}>{Math.round(h.rate * 100)}%</span>
      <span className="text-[10px] text-muted">{h.hits}/{h.n}</span>
    </span>
  );
}

export function Odds({ v, fmt }: { v: number | null | undefined; fmt: OddsFormat }) {
  return <span className="tabular-nums">{formatOdds(v, fmt)}</span>;
}

export function edgeColor(e: number | null | undefined) {
  if (e == null) return "text-dim";
  if (e >= 0.07) return "text-pos font-semibold";
  if (e >= 0.03) return "text-warn font-semibold";
  if (e > 0) return "text-fg";
  return "text-neg/80";
}

export function edgeBg(e: number | null | undefined) {
  if (e == null || e <= 0) return undefined;
  if (e >= 0.07) return `rgba(34,197,94,${Math.min(0.55, 0.18 + (e - 0.07) * 3)})`;
  if (e >= 0.03) return `rgba(234,179,8,${0.14 + (e - 0.03) * 3})`;
  return `rgba(234,179,8,${0.04 + e})`;
}

export function Edge({ e }: { e: number | null | undefined }) {
  return <span className={cx("tabular-nums", edgeColor(e))}>{formatPct(e)}</span>;
}

export function DvpCell({ rank, favor, total }: { rank: number | null; favor: number | null; total: number }) {
  if (rank == null || favor == null) return <span className="text-dim">—</span>;
  const c = favor >= 0.67 ? "text-pos bg-pos-soft" : favor < 0.33 ? "text-neg bg-neg-soft" : "text-fg bg-panel-2";
  return (
    <span className={cx("inline-flex min-w-11 justify-center rounded-md px-1.5 py-1 text-sm font-semibold", c)} title={`Rank ${rank} of ${total} (1 = toughest defense, ${total} = softest)`}>
      {rank}
    </span>
  );
}

export function Pill({ active, onClick, children, className }: { active?: boolean; onClick?: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition",
        active ? "border-pos/50 bg-pos/15 text-pos" : "border-line bg-panel text-muted hover:border-line-2 hover:text-fg",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
export function fmtDay(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const tmr = new Date(); tmr.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === tmr.toDateString()) return "Tomorrow";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}
/** "Tonight · Mon, Dec 28 · 10:40 PM". Today before 5 PM, Tonight from 5 PM on, just the date on other days. */
export function fmtGameTime(iso: string, now = new Date()) {
  const d = new Date(iso);
  const word = d.toDateString() !== now.toDateString() ? "" : d.getHours() >= 17 ? "Tonight · " : "Today · ";
  return `${word}${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} · ${fmtTime(iso)}`;
}
export function fmtLine(n: number) {
  return Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1);
}

/** Sportsbook name with brand-colored mark (or logo image if one is configured). */
export function BookBadge({ book, size = "sm", className, iconOnly }: { book: string; size?: "xs" | "sm" | "md"; className?: string; iconOnly?: boolean }) {
  const b = BOOK_BY_KEY[book];
  const [imgOk, setImgOk] = useState(true);
  if (!b) return <span className={className}>{book}</span>;
  const dot = size === "md" ? 18 : size === "sm" ? 14 : 11;
  const text = size === "md" ? "text-sm font-medium" : size === "sm" ? "text-[11px]" : "text-[10px]";
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap", text, className)} title={b.name}>
      {b.logo && imgOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={b.logo} alt="" width={dot} height={dot} className="shrink-0 rounded-[4px] bg-white" style={{ width: dot, height: dot }} onError={() => setImgOk(false)} />
      ) : (
        <span className="inline-flex shrink-0 items-center justify-center rounded font-black text-black" style={{ width: dot, height: dot, background: b.color, fontSize: dot * 0.62 }}>
          {b.name[0]}
        </span>
      )}
      {!iconOnly && <span className="truncate">{b.name}</span>}
    </span>
  );
}

/** Dollars available at a prediction market's price. Shows nothing for books that don't say (sportsbooks). In an opened prop use BookMoney, which also has Polymarket. */
export function Liquidity({ money, word, className }: { money?: number | null; word?: boolean /* "$1.2k available" */; className?: string }) {
  if (money == null) return null;
  return <span className={cx("whitespace-nowrap text-[11.5px] font-normal tabular-nums tracking-normal text-dim", className)} title={`${fullMoney(money)} available to bet at this price`}>{shortMoney(money)}{word ? " available" : <span className="sr-only"> available</span>}</span>;
}

/** Background and text colors from best to worst for the bet: strong green, green, yellow, red, strong red. */
export const TINTS = ["bg-pos/30 text-pos", "bg-pos/12 text-pos", "bg-warn/12 text-warn", "bg-neg/12 text-neg", "bg-neg/28 text-neg"];

/** Edge color against the user's floor (in %): green at the floor, light green from halfway there, yellow below that, red once the bet loses money. */
export function edgeTint(edge: number | null, floor: number) {
  if (edge == null) return "text-dim";
  return TINTS[edge > 0 && edge >= floor / 100 ? 0 : edge > 0 && edge >= floor / 200 ? 1 : edge >= 0 ? 2 : edge > -0.1 ? 3 : 4];
}

export const CHIP = "inline-block min-w-9 rounded-md px-1.5 py-0.5 text-center font-semibold";
export const gradeTint = (g: string) => TINTS["ABCDF".indexOf(g[0])] ?? "text-muted";
/** Defense colors. favor: 0 = worst for the bet, 1 = best. */
export const favorTint = (favor: number | null) => (favor == null ? "text-muted" : TINTS[favor >= 0.8 ? 0 : favor >= 0.6 ? 1 : favor >= 0.4 ? 2 : favor >= 0.2 ? 3 : 4]);

/** Round arrow on the edge of a side panel that collapses or reopens it. `points`: the way the arrow faces. */
export function EdgeHandle({ label, expanded, points, tab, className, onClick }: { label: string; expanded: boolean; points: "left" | "right"; /** a tab attached to the right edge of the screen, instead of a circle on a panel's edge */ tab?: boolean; className?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-expanded={expanded} aria-label={label} title={label}
      className={cx("absolute z-10 flex items-center justify-center border border-line-2 bg-panel text-muted shadow hover:bg-panel-2 hover:text-strong", tab ? "h-11 w-[18px] rounded-l-lg border-r-0" : "h-7 w-7 rounded-full", className)}>
      <IChevron className={cx("h-3.5 w-3.5", points === "left" && "rotate-180")} />
    </button>
  );
}

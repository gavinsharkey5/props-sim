"use client";
import { TEAM_DATA } from "@/lib/mock/teams";
import type { Team } from "@/lib/types";
import { TeamLogo, cx } from "../ui";
import ModelUpload from "./ModelUpload";
import { useModel } from "@/lib/model/useModel";

const ESPN_CODE: Record<string, string> = { WAS: "wsh" };
const NFL: Record<string, Team> = Object.fromEntries(TEAM_DATA.NFL.map(([abbr, name, color]) => [abbr, {
  id: abbr, sport: "NFL", abbr, name, color, record: "", logo: `https://a.espncdn.com/i/teamlogos/nfl/500/${ESPN_CODE[abbr] ?? abbr.toLowerCase()}.png`,
} satisfies Team]));
export const nflTeam = (abbr: string) => NFL[abbr];

export function TeamCell({ abbr }: { abbr: string }) {
  const t = NFL[abbr];
  return <span className="flex items-center gap-2 whitespace-nowrap"><TeamLogo team={t} size={22} /><span className="font-semibold text-strong">{abbr}</span></span>;
}

export function ModelHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="page-title text-xl font-bold">{title}</h1>
        <p className="mt-0.5 text-[13px] text-muted">{sub}</p>
      </div>
      <ModelUpload />
    </div>
  );
}

/** Shown in place of a page's tables until a Mastersheet is uploaded. */
export function NoModel() {
  const { loading } = useModel();
  return (
    <div className="rounded-xl border border-dashed border-line bg-panel px-6 py-12 text-center">
      {loading ? <div className="text-sm text-muted">Loading model…</div> : <>
        <div className="font-semibold text-strong">Upload your NFL Mastersheet to see the model</div>
        <p className="mx-auto mt-1 max-w-[520px] text-[13px] text-muted">The .xlsx is read in your browser. Only the model tabs (talent ranks, OL, play-callers, pace, skill rooms, schedule) are saved to the site. Replace it any time you update the sheet.</p>
      </>}
    </div>
  );
}

export const th = "px-3 py-2 text-center font-medium";
export const td = "border-t border-line px-3 py-2.5 text-center tabular-nums";
export const Rank = ({ n, invert, cls }: { n: number | null | undefined; invert?: boolean; cls?: string }) => {
  if (n == null) return <span className="text-dim">—</span>;
  const good = invert ? n > 21.33 : n <= 10.67;
  const bad = invert ? n <= 10.67 : n > 21.33;
  return <span className={cx("font-semibold", good ? "text-pos" : bad ? "text-neg" : "text-fg", cls)}>{Math.round(n)}</span>;
};

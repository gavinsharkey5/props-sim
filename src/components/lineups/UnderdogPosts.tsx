import FitRow from "@/components/FitRow";
import { TeamMark, cx, fmtDay, fmtTime } from "@/components/ui";
import type { UnderdogPost } from "@/lib/data/underdog";
import { injuryBadge } from "@/lib/injury";
import { shortName } from "@/lib/names";
import { tidyPosts, type BriefLine } from "@/lib/postBrief";
import type { Team } from "@/lib/types";

const BADGE: Record<string, [string, string]> = {
  Available: ["IN", "bg-pos/15 text-up"], Starting: ["START", "bg-pos/15 text-up"],
  "No Practice": ["DNP", "bg-neg/20 text-down"], Limited: ["LTD", "bg-warn/20 text-warn"], "Full Practice": ["FULL", "bg-pos/15 text-up"],
};
const PER_ROW = 2; // names on one phone line

/**
 * Underdog's posts about one game, newest first, cut down to who and what status. Each links to X, and its full text is in the hover text.
 * `days` adds the day, for posts that can be from yesterday; that longer time sits above the text on phones.
 */
export default function UnderdogPosts({ sport, posts, sides, teams, max, days }: { sport: "NBA" | "NFL"; posts: UnderdogPost[]; sides: string[]; teams: (Team | undefined)[]; max: number; days?: boolean }) {
  const tidy = tidyPosts(posts, sides, max);
  if (!tidy.length) return null;
  return (
    <div className="border-t border-line px-4 py-2.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-dim">Underdog {sport} on X</h3>
      <ul className={`mt-1 grid gap-x-3 ${days ? "gap-y-1 sm:grid-cols-[auto_1fr] sm:gap-y-0" : "grid-cols-[auto_1fr]"}`}>
        {tidy.map((p) => (
          <li key={p.id} className="col-span-full grid grid-cols-subgrid">
            <a href={`https://x.com/Underdog${sport}/status/${p.id}`} title={p.text} target="_blank" rel="noopener noreferrer" className="group col-span-full grid grid-cols-subgrid py-1 text-[13px] leading-snug text-fg hover:text-strong">
              <span className="whitespace-nowrap text-[13px] font-semibold leading-snug text-strong">{days && `${fmtDay(p.at)} `}{fmtTime(p.at)}</span>
              {p.lines
                ? <FitRow className="min-w-0"><div className="space-y-1 sm:min-w-0">{p.lines.map((l, i) => <Line key={i} l={l} team={teams.find((t) => t && t.abbr === l.team)} />)}</div></FitRow>
                : <span className="min-w-0 group-hover:underline">{p.text}</span>}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "[logo] OUT  De'Aaron Fox, Keldon Johnson (hamstring)" */
function Line({ l, team }: { l: BriefLine; team?: Team }) {
  const [badge, cls] = BADGE[l.status] ?? injuryBadge(l.status);
  const rows = Array.from({ length: Math.ceil(l.names.length / PER_ROW) }, (_, i) => l.names.slice(i * PER_ROW, (i + 1) * PER_ROW));
  const all = l.names.map((n) => n.name);
  return (
    <div className="flex items-start gap-2">
      <TeamMark team={team} size={16} className="mt-px" />
      <span className="w-[49px] shrink-0 text-center"><span aria-label={l.status} className={cx("inline-block rounded px-1.5 text-[10px] font-extrabold leading-[16px] tracking-wide", cls)}>{badge}</span></span>
      <span className="group-hover:underline max-sm:whitespace-nowrap sm:min-w-0">
        {rows.map((row, r) => (
          <span key={r} className="max-sm:block">
            {row.map((n, i) => (
              <span key={n.name}>
                <span className="sm:hidden">{shortName(n.name, all)}</span><span className="whitespace-nowrap max-sm:hidden">{n.name}</span>
                {n.why && <span className="text-muted"> ({n.why})</span>}
                {(i < row.length - 1 || r < rows.length - 1) && ", "}
              </span>
            ))}
            {r === rows.length - 1 && l.when && <span className="text-muted"> · {l.when}</span>}
          </span>
        ))}
      </span>
    </div>
  );
}

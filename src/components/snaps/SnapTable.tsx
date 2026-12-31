"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { SortTh, sortControl, sortRows, type Getters, type SortState } from "@/components/sortable";
import { Headshot, cx } from "@/components/ui";
import { shortName } from "@/lib/names";
import { GROUP_NAME, SIDE_GROUPS, cellFor, type GroupKey, type SnapGroup, type TeamPlayer, type TeamSide, type WeekState } from "@/lib/snapCounts";

const COPY = {
  snaps: { label: "Snap counts by week", none: "No snap counts for this team yet.", tip: "Share of team snaps in games he was active.", zero: "Dressed, no snaps on this side", sumTip: "", full: 1 },
  // a 40% share of the targets is about as high as it gets, so that is the darkest green
  targets: { label: "Targets by week", none: "No targets for this team yet.", tip: "Share of team targets in games he was active.", zero: "Active, no targets", sumTip: "Share of all the team's targets.", full: 0.4 },
  "redzone-all": { label: "Red zone plays by week", none: "No red zone plays for this team yet.", tip: "Share of the team's red zone plays he threw, ran or was targeted on, in games he was active.", zero: "Active, none in the red zone", sumTip: "Share of all the team's red zone plays. A pass counts for the passer and the receiver, so groups add up to more than 100%.", full: 0.5 },
  "redzone-rush": { label: "Red zone carries by week", none: "No red zone carries for this team yet.", tip: "Share of the team's red zone carries in games he was active.", zero: "Active, none in the red zone", sumTip: "Share of all the team's red zone carries.", full: 0.8 },
  "redzone-targets": { label: "Red zone targets by week", none: "No red zone targets for this team yet.", tip: "Share of the team's red zone targets in games he was active.", zero: "Active, none in the red zone", sumTip: "Share of all the team's red zone targets.", full: 0.4 },
};
const START: SortState = { key: "total", dir: -1 };
const photo = (espn?: string) => (espn ? `https://a.espncdn.com/i/headshots/nfl/players/full/${espn}.png` : undefined);
const pct = (n: number) => `${Math.round(n * 100)}%`;
/** The more he plays, the greener the cell. One color, since a small share isn't bad for a bet. Drawn over the background, so the row's hover color still shows. */
const shade = (share: number | null, full: number) => {
  if (!share) return undefined;
  const c = `color-mix(in srgb, var(--color-pos) ${Math.round(Math.min(share / full, 1) * 40)}%, transparent)`;
  return { backgroundImage: `linear-gradient(${c}, ${c})` };
};
/** ESPN's game logs have nothing we show for defenders, so their page would be empty. */
const linkable = (g: GroupKey) => g === "TWO" || SIDE_GROUPS.offense.includes(g as SnapGroup);
/** Stays put while the weeks scroll under it, so it needs a solid background. */
const PIN = "sticky left-0 z-10 border-r border-line";

export default function SnapTable({ kind, weeks, side: { groups }, links, color }: { kind: keyof typeof COPY; weeks: WeekState[]; side: TeamSide; links: boolean; color?: string }) {
  const [sort, setSort] = useState<SortState>(START);
  const copy = COPY[kind];
  const names = useMemo(() => groups.flatMap((g) => g.players.map((p) => p.name)), [groups]);
  const getters = useMemo<Getters<TeamPlayer>>(() => ({
    total: (p) => p.total, pct: (p) => p.pct,
    ...Object.fromEntries(weeks.map((_, i) => [`w${i}`, (p: TeamPlayer) => p.weeks[i]?.[0]])),
  }), [weeks]);
  const by = sortControl(sort, setSort);
  if (!groups.length) return <div className="rounded-xl bg-panel p-10 text-center text-muted">{copy.none}</div>;
  const th = "h-9 whitespace-nowrap border-b border-line bg-panel-2 px-2 text-center text-[12px] font-semibold text-muted";
  return (
    <div className="overflow-hidden rounded-xl bg-panel">
      <div className="overflow-x-auto" role="region" aria-label={copy.label} tabIndex={0}>
        <table className="w-full border-separate border-spacing-0 tabular-nums">
          {groups.map((g) => (
            <tbody key={g.key}>
              <tr>
                <th scope="col" className={cx(th, PIN, "px-3 text-left text-[13px] text-strong sm:px-4")}>{GROUP_NAME[g.key]}</th>
                {weeks.map((_, i) => <SortTh key={i} quiet label={`Wk ${i + 1}`} {...by(`w${i}`)} className={th} />)}
                <SortTh quiet label="Total" {...by("total")} className={cx(th, "border-l")} />
                <SortTh quiet label="Season %" title={copy.tip} {...by("pct")} className={cx(th, "pr-3 sm:pr-4")} />
              </tr>
              {sortRows(g.players, getters, sort).map((p) => (
                <tr key={p.id} className="group">
                  <th scope="row" className={cx(PIN, "border-b bg-(--color-panel) px-3 py-1.5 text-left font-medium group-hover:bg-(--color-panel-2) sm:px-4")}>
                    <span className="flex items-center gap-2 whitespace-nowrap text-[13px] sm:gap-2.5 sm:text-[14px]">
                      <Headshot name={p.name} color={color} size={28} src={photo(p.espn)} />
                      <Name p={p} names={names} link={links && linkable(g.key)} />
                    </span>
                  </th>
                  {weeks.map((w, i) => <WeekCell key={i} week={w} at={p.weeks[i]} copy={copy} />)}
                  <td className="border-b border-l border-line px-2 text-center text-[14px] font-semibold text-fg group-hover:bg-panel-2">{p.total}</td>
                  <td title={copy.tip} style={shade(p.pct, copy.full)} className="border-b border-line px-2 pr-3 text-center text-[14px] font-bold text-fg group-hover:bg-panel-2 sm:pr-4">{p.pct == null ? "–" : pct(p.pct)}</td>
                </tr>
              ))}
              {g.sum && (
                <tr>
                  <th scope="row" className={cx(PIN, "h-[46px] whitespace-nowrap border-b bg-panel-2 px-3 text-left text-[13px] font-semibold text-strong sm:px-4 sm:text-[14px]")}>{g.sum.name}</th>
                  {weeks.map((w, i) => <WeekCell key={i} week={w} at={g.sum!.weeks[i]} copy={copy} sum />)}
                  <td className="border-b border-l border-line bg-panel-2 px-2 text-center text-[14px] font-semibold text-fg">{g.sum.total}</td>
                  <td title={copy.sumTip} className="border-b border-line bg-panel-2 px-2 pr-3 text-center text-[14px] font-bold text-fg sm:pr-4">{g.sum.pct == null ? "–" : pct(g.sum.pct)}</td>
                </tr>
              )}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

function Name({ p, names, link }: { p: TeamPlayer; names: string[]; link: boolean }) {
  const text = <><span className="sm:hidden">{shortName(p.name, names)}</span><span className="max-sm:hidden">{p.name}</span></>;
  return link && p.espn ? <Link href={`/player/NFL-${p.espn}`} aria-label={p.name} className="text-strong hover:underline">{text}</Link> : <span className="text-fg">{text}</span>;
}

function WeekCell({ week, at, copy, sum }: { sum?: boolean; week: WeekState; at: [number, number] | null; copy: (typeof COPY)[keyof typeof COPY] }) {
  const c = cellFor(week, at);
  const td = cx("h-[46px] min-w-[46px] border-b border-line px-1.5 text-center", sum ? "bg-panel-2" : "group-hover:bg-panel-2");
  if (c.kind === "blank") return <td className={td} title="Not in the data yet" />;
  if (c.kind === "bye") return <td className={cx(td, "text-[11px] font-medium text-dim/70")}>BYE</td>;
  if (c.kind === "dnp") return <td className={cx(td, "text-[13px] text-dim")} title="Did not play">–</td>;
  return (
    <td className={td} style={sum ? undefined : shade(c.pct, copy.full)} title={!sum && c.kind === "zero" ? copy.zero : undefined}>
      <span className={cx("block", c.kind === "zero" && "opacity-50")}>
        <span className="block text-[11px] leading-[14px] text-muted">{c.snaps}</span>
        <span className="block text-[13.5px] font-bold leading-[17px] text-fg">{pct(c.pct)}</span>
      </span>
    </td>
  );
}

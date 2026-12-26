"use client";
import { useState } from "react";
import { useModel } from "@/lib/model/useModel";
import { pct } from "@/lib/model/lookup";
import { SortTh, useSort } from "@/components/sortable";
import { ModelHeader, NoModel, RankChip, nflTeam } from "@/components/model/common";
import { TINTS, TeamLogo, cx } from "@/components/ui";
import type { MTeam } from "@/lib/model/types";

/** A share of targets or carries, green when it is good for overs. */
function Share({ v, good }: { v: number | null | undefined; good: boolean }) {
  if (v == null) return <span className="text-dim">—</span>;
  return <span className={cx("inline-block min-w-[58px] rounded-md px-1.5 py-0.5", good ? cx(TINTS[1], "font-semibold") : "text-fg")}>{pct(v)}</span>;
}
const atLeast = (v: number | null | undefined, floor: number) => v != null && v >= floor;

function Caller({ t, name, note }: { t: MTeam; name?: string; note?: string }) {
  const team = nflTeam(t.abbr);
  return (
    <div className="flex items-center gap-3" title={team?.name}>
      <TeamLogo team={team} size={26} />
      <div className="min-w-0">
        <div className="truncate font-semibold text-strong max-sm:max-w-[104px]">{name ?? "—"}</div>
        <div className="truncate text-[12px] text-muted max-sm:max-w-[104px]">{t.abbr}{note && <span className="text-dim"> · {note}</span>}</div>
      </div>
    </div>
  );
}

const past = (t: MTeam) => (t.pass?.priorTeams ? `before: ${t.pass.priorTeams}` : t.pass?.status === "HISTORY" ? undefined : "first-time play-caller");

const H = "px-1.5 pb-2.5 pt-1 text-center font-medium";
const D = "border-t border-line/60 bg-panel px-1.5 py-2 text-center tabular-nums group-hover:bg-panel-2";
const FIRST = "sticky left-0 z-[1] pl-4 !text-left"; // the name stays put when the table scrolls sideways
const EDGE = "border-l border-l-line/60"; // starts a column group
const BOX = "overflow-auto rounded-xl bg-panel lg:max-h-[calc(100dvh-275px)] min-[106rem]:max-h-[calc(100dvh-215px)]";

export default function ModelCallers() {
  const { model } = useModel();
  const [tab, setTab] = useState<"offense" | "defense">("offense"); // large monitors show both
  const all = Object.values(model?.teams ?? {});
  const oc = useSort(all.filter((t) => t.oc), {
    name: (t) => t.oc?.name, rank: (t) => t.oc?.rank, seasons: (t) => t.pass?.seasons, top: (t) => t.pass?.topShare, cons: (t) => t.pass?.topConsist,
    top3: (t) => t.pass?.top3, wr1: (t) => t.pass?.wr1, te1: (t) => t.pass?.te1, rb: (t) => t.pass?.rbGroup, hhi: (t) => t.pass?.hhi,
    lead: (t) => t.rush?.leadShare, i5: (t) => t.rush?.inside5, qb: (t) => t.rush?.qbRun,
  }, ["name", "rank", "cons"]); // these start low to high
  const dc = useSort(all.filter((t) => t.dc), { name: (t) => t.dc?.name, rank: (t) => t.dc?.rank }, ["name", "rank"]);
  return (
    <div className="space-y-5 pb-6 pt-2">
      <ModelHeader title="Play-Callers" sub="How each play-caller has shared the ball, 2016–2025. Green shares tend to support overs." />
      {!model ? <NoModel /> : <>
        <div role="tablist" aria-label="Side of the ball" className="flex gap-1 min-[106rem]:hidden">
          {([["offense", "Offense"], ["defense", "Defense"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("h-9 rounded-lg px-3 text-[14px] font-semibold", tab === k ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>{l}</button>
          ))}
        </div>
        <div className="grid items-start gap-4 min-[106rem]:grid-cols-[minmax(0,1fr)_340px]">
          <div className={cx(BOX, tab !== "offense" && "max-[106rem]:hidden")}>
            <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-[13.5px]">
              <thead className="sticky top-0 z-10 bg-panel text-[12.5px] text-muted">
                <tr className="text-[12px] text-dim">
                  <th className={cx(FIRST, "bg-panel")} />
                  <th colSpan={2} className="pt-3" />
                  <th colSpan={7} className={cx(EDGE, "pt-3 font-medium")}>Share of targets</th>
                  <th colSpan={3} className={cx(EDGE, "pt-3 font-medium")}>Share of carries</th>
                </tr>
                <tr>
                  <SortTh quiet label="Play-caller" {...oc.props("name")} align="left" className={cx(H, FIRST, "bg-panel")} />
                  <SortTh quiet label="Rank" {...oc.props("rank")} className={H} title="Offensive play-caller rank (1 = best)" />
                  <SortTh quiet label="Seasons" {...oc.props("seasons")} className={H} title="Seasons calling plays" />
                  <SortTh quiet label="Top target" {...oc.props("top")} className={cx(H, EDGE)} title="Average share for his most targeted player. Green at 26%" />
                  <SortTh quiet label="Swing" {...oc.props("cons")} className={H} title="How much the top target's share changes from year to year. Lower is more reliable, green at 3% or less" />
                  <SortTh quiet label="Top 3" {...oc.props("top3")} className={H} title="Combined share for his three most targeted players. Green at 60%" />
                  <SortTh quiet label="WR1" {...oc.props("wr1")} className={H} title="Green at 26%" />
                  <SortTh quiet label="TE1" {...oc.props("te1")} className={H} title="Green at 20%" />
                  <SortTh quiet label="All RBs" {...oc.props("rb")} className={H} title="Running backs' combined share of targets. Green at 20%" />
                  <SortTh quiet label="Focus" {...oc.props("hhi")} className={H} title="Target concentration (HHI). Higher means fewer players get the ball" />
                  <SortTh quiet label="Lead back" {...oc.props("lead")} className={cx(H, EDGE)} title="Lead back's share of carries. Green at 60%" />
                  <SortTh quiet label="Inside 5" {...oc.props("i5")} className={H} title="Lead back's share of carries inside the 5-yard line. Green at 60%" />
                  <SortTh quiet label="QB runs" {...oc.props("qb")} className={cx(H, "pr-4")} title="Designed runs for the quarterback" />
                </tr>
              </thead>
              <tbody>
                {oc.sorted.map((t) => (
                  <tr key={t.abbr} className="group">
                    <td className={cx(D, FIRST)}><Caller t={t} name={t.oc?.name} note={past(t)} /></td>
                    <td className={D}><RankChip n={t.oc?.rank} /></td>
                    <td className={D}>{t.pass?.seasons ?? "—"}</td>
                    <td className={cx(D, EDGE)}><Share v={t.pass?.topShare} good={atLeast(t.pass?.topShare, 0.26)} /></td>
                    <td className={D}><Share v={t.pass?.topConsist} good={t.pass?.topConsist != null && t.pass.topConsist <= 0.03} /></td>
                    <td className={D}><Share v={t.pass?.top3} good={atLeast(t.pass?.top3, 0.6)} /></td>
                    <td className={D}><Share v={t.pass?.wr1} good={atLeast(t.pass?.wr1, 0.26)} /></td>
                    <td className={D}><Share v={t.pass?.te1} good={atLeast(t.pass?.te1, 0.2)} /></td>
                    <td className={D}><Share v={t.pass?.rbGroup} good={atLeast(t.pass?.rbGroup, 0.2)} /></td>
                    <td className={D}>{t.pass?.hhi?.toFixed(3) ?? "—"}</td>
                    <td className={cx(D, EDGE)}><Share v={t.rush?.leadShare} good={atLeast(t.rush?.leadShare, 0.6)} /></td>
                    <td className={D}><Share v={t.rush?.inside5} good={atLeast(t.rush?.inside5, 0.6)} /></td>
                    <td className={cx(D, "pr-4")}>{pct(t.rush?.qbRun)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={cx(BOX, "max-[106rem]:max-w-[520px]", tab !== "defense" && "max-[106rem]:hidden")}>
            <table className="w-full border-separate border-spacing-0 text-[13.5px]">
              <thead className="sticky top-0 z-10 bg-panel text-[12.5px] text-muted">
                <tr>
                  <SortTh quiet label="Defensive play-caller" {...dc.props("name")} align="left" className={cx(H, "pl-4 pt-3 !text-left")} />
                  <SortTh quiet label="Rank" {...dc.props("rank")} className={cx(H, "pr-4 pt-3")} title="1 = best defense" />
                </tr>
              </thead>
              <tbody>
                {dc.sorted.map((t) => (
                  <tr key={t.abbr} className="group">
                    <td className={cx(D, "pl-4 !text-left")}><Caller t={t} name={t.dc?.name} /></td>
                    <td className={cx(D, "pr-4")}><RankChip n={t.dc?.rank} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>}
    </div>
  );
}

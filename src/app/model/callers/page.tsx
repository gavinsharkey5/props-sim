"use client";
import { useModel } from "@/lib/model/useModel";
import { pct } from "@/lib/model/lookup";
import { SortTh, useSort } from "@/components/sortable";
import { ModelHeader, NoModel, Rank, TeamCell, td, th } from "@/components/model/common";
import { cx } from "@/components/ui";
import type { MTeam } from "@/lib/model/types";

/** Share cell: bold green at or above a level worth betting into. */
const Share = ({ v, hi }: { v: number | null | undefined; hi: number }) => <span className={cx(v != null && v >= hi ? "font-semibold text-pos" : "text-fg")}>{pct(v)}</span>;

export default function ModelCallers() {
  const { model } = useModel();
  const teams = Object.values(model?.teams ?? {}).filter((t) => t.oc);
  const oc = useSort(teams, {
    name: (t) => t.oc?.name, team: (t) => t.abbr, rank: (t) => t.oc?.rank, seasons: (t) => t.pass?.seasons, top: (t) => t.pass?.topShare, cons: (t) => t.pass?.topConsist,
    top3: (t) => t.pass?.top3, wr1: (t) => t.pass?.wr1, te1: (t) => t.pass?.te1, rb: (t) => t.pass?.rbGroup, hhi: (t) => t.pass?.hhi,
    lead: (t) => t.rush?.leadShare, i5: (t) => t.rush?.inside5, qb: (t) => t.rush?.qbRun,
  }, ["name", "team"]);
  const dcs = useSort(Object.values(model?.teams ?? {}).filter((t: MTeam) => t.dc), { name: (t) => t.dc?.name, team: (t) => t.abbr, rank: (t) => t.dc?.rank }, ["name", "team"]);
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ModelHeader title="Play-Callers" sub="How each offensive play-caller has spread the ball across every team he's called plays for (2016–2025). Green = a share that tends to support overs." />
      {!model ? <NoModel /> : <>
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full min-w-[1150px] text-[13px]">
            <thead className="bg-panel-2 text-[12px] text-muted">
              <tr>
                <SortTh label="Play-caller" {...oc.props("name")} align="left" className={cx(th, "pl-4 text-left")} />
                <SortTh label="Team" {...oc.props("team")} align="left" className={cx(th, "text-left")} />
                <SortTh label="Rank" {...oc.props("rank")} className={th} />
                <SortTh label="Yrs" {...oc.props("seasons")} className={th} title="Seasons calling plays" />
                <SortTh label="#1 Tgt" {...oc.props("top")} className={th} title="Average target share of his #1 target" />
                <SortTh label="Std" {...oc.props("cons")} className={th} title="How much the #1 share moves year to year (lower = more reliable)" />
                <SortTh label="Top 3" {...oc.props("top3")} className={th} />
                <SortTh label="WR1" {...oc.props("wr1")} className={th} />
                <SortTh label="TE1" {...oc.props("te1")} className={th} />
                <SortTh label="RB Grp" {...oc.props("rb")} className={th} title="Running backs' combined target share" />
                <SortTh label="HHI" {...oc.props("hhi")} className={th} title="Target concentration (higher = funnels to fewer players)" />
                <SortTh label="Lead RB" {...oc.props("lead")} className={th} title="Lead back's carry share" />
                <SortTh label="Inside 5" {...oc.props("i5")} className={th} title="Lead back's share of carries inside the 5" />
                <SortTh label="QB Runs" {...oc.props("qb")} className={cx(th, "pr-4")} title="QB designed-run share" />
              </tr>
            </thead>
            <tbody>
              {oc.sorted.map((t) => (
                <tr key={t.abbr} className="hover:bg-panel-2/60">
                  <td className={cx(td, "pl-4 text-left")}>
                    <div className="whitespace-nowrap font-semibold text-strong">{t.oc?.name}</div>
                    <div className="max-w-[260px] truncate text-[11.5px] text-dim" title={t.pass?.example}>{t.pass?.priorTeams ? `Before: ${t.pass.priorTeams}` : t.pass?.status === "HISTORY" ? "" : "First-time play-caller"}</div>
                  </td>
                  <td className={cx(td, "text-left")}><TeamCell abbr={t.abbr} /></td>
                  <td className={td}><Rank n={t.oc?.rank} /></td>
                  <td className={td}>{t.pass?.seasons ?? "—"}</td>
                  <td className={td}><Share v={t.pass?.topShare} hi={0.26} /></td>
                  <td className={cx(td, t.pass?.topConsist != null && t.pass.topConsist <= 0.03 ? "text-pos" : "text-fg")}>{pct(t.pass?.topConsist)}</td>
                  <td className={td}><Share v={t.pass?.top3} hi={0.6} /></td>
                  <td className={td}><Share v={t.pass?.wr1} hi={0.26} /></td>
                  <td className={td}><Share v={t.pass?.te1} hi={0.2} /></td>
                  <td className={td}><Share v={t.pass?.rbGroup} hi={0.2} /></td>
                  <td className={td}>{t.pass?.hhi?.toFixed(3) ?? "—"}</td>
                  <td className={td}><Share v={t.rush?.leadShare} hi={0.6} /></td>
                  <td className={td}><Share v={t.rush?.inside5} hi={0.6} /></td>
                  <td className={cx(td, "pr-4")}>{pct(t.rush?.qbRun)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="max-w-[560px] overflow-hidden rounded-xl border border-line bg-panel">
          <div className="border-b border-line px-4 py-2.5 text-[13px] font-semibold text-strong">Defensive Play-Callers</div>
          <table className="w-full text-[13px]">
            <thead className="bg-panel-2 text-[12px] text-muted">
              <tr>
                <SortTh label="Rank" {...dcs.props("rank")} className={cx(th, "pl-4")} />
                <SortTh label="Play-caller" {...dcs.props("name")} align="left" className={cx(th, "text-left")} />
                <SortTh label="Team" {...dcs.props("team")} align="left" className={cx(th, "pr-4 text-left")} />
              </tr>
            </thead>
            <tbody>
              {dcs.sorted.map((t) => (
                <tr key={t.abbr} className="hover:bg-panel-2/60">
                  <td className={cx(td, "pl-4")}><Rank n={t.dc?.rank} /></td>
                  <td className={cx(td, "text-left font-semibold text-strong")}>{t.dc?.name}</td>
                  <td className={cx(td, "pr-4 text-left")}><TeamCell abbr={t.abbr} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </div>
  );
}

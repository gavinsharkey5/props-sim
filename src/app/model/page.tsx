"use client";
import { Fragment, useState } from "react";
import { useModel } from "@/lib/model/useModel";
import { pct } from "@/lib/model/lookup";
import type { MTeam } from "@/lib/model/types";
import { SortTh, useSort } from "@/components/sortable";
import { ModelHeader, NoModel, Rank, TeamCell, td, th } from "@/components/model/common";
import { cx } from "@/components/ui";

const n1 = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toFixed(d));
const signed = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`);

function Detail({ t }: { t: MTeam }) {
  const Item = ({ k, v, title }: { k: string; v: React.ReactNode; title?: string }) => (
    <div title={title} className="flex items-baseline justify-between gap-3 py-0.5"><span className="text-dim">{k}</span><span className="tabular-nums text-fg">{v}</span></div>
  );
  return (
    <div className="grid gap-x-8 gap-y-4 px-4 py-4 text-[12.5px] md:grid-cols-3">
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Passing tendencies · {t.oc?.name ?? "OC"}</div>
        <Item k="#1 target share" v={pct(t.pass?.topShare)} />
        <Item k="Consistency (std)" v={pct(t.pass?.topConsist)} title="Lower = he feeds his top target the same share every year" />
        <Item k="Top-3 combined" v={pct(t.pass?.top3)} />
        <Item k="WR1 / TE1 share" v={`${pct(t.pass?.wr1)} / ${pct(t.pass?.te1)}`} />
        <Item k="TE / RB group share" v={`${pct(t.pass?.teGroup)} / ${pct(t.pass?.rbGroup)}`} />
        <Item k="Seasons calling" v={t.pass?.seasons ?? "—"} />
        {t.pass?.example && <div className="mt-1 text-dim">Peak: <span className="text-fg">{t.pass.example}</span></div>}
      </div>
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Run game</div>
        <Item k="Lead back carry share" v={pct(t.rush?.leadShare)} />
        <Item k="RB2 carry share" v={pct(t.rush?.rank2)} />
        <Item k="Lead back inside-5 share" v={pct(t.rush?.inside5)} />
        <Item k="QB designed runs" v={pct(t.rush?.qbRun)} />
        <Item k="Neutral rush rate" v={pct(t.rush?.neutralRush)} />
        <Item k="Lead back YPC" v={n1(t.rush?.ypc, 2)} />
        {t.rush?.example && <div className="mt-1 text-dim">Peak: <span className="text-fg">{t.rush.example}</span></div>}
      </div>
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Skill rooms & schedule</div>
        <Item k="Top WRs" v={<span className="truncate">{t.rooms?.topWR || "—"}</span>} />
        <Item k="Top RBs" v={t.rooms?.topRB || "—"} />
        <Item k="Top TEs" v={t.rooms?.topTE || "—"} />
        <Item k="Room score" v={n1(t.rooms?.score)} />
        <Item k="SOS rank (1 = hardest)" v={t.sos?.rank ?? "—"} />
        <Item k="Wk 15–17" v={t.sos?.opps || "—"} />
        {t.pace && <div className="mt-1 text-dim">Pace numbers from {t.oc?.name ?? "the OC"}&apos;s {t.pace.season} season ({t.pace.team})</div>}
      </div>
    </div>
  );
}

export default function ModelTeams() {
  const { model } = useModel();
  const teams = Object.values(model?.teams ?? {}).sort((a, b) => a.abbr.localeCompare(b.abbr));
  const [open, setOpen] = useState<string | null>(null);
  const { sorted, props } = useSort(teams, {
    team: (t) => t.abbr, oc: (t) => t.oc?.rank, oc_name: (t) => t.oc?.name, pace: (t) => t.oc?.paceRank, pass: (t) => t.pace?.passRate, proe: (t) => t.pace?.proe,
    plays: (t) => t.pace?.plays, ppg: (t) => t.pace?.ppg, ol: (t) => t.olRank, rooms: (t) => t.rooms?.overall, wr: (t) => t.rooms?.wr, rb: (t) => t.rooms?.rb, te: (t) => t.rooms?.te,
    dc: (t) => t.dc?.rank, sos: (t) => t.sos?.rank,
  }, ["team", "oc_name"]);
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ModelHeader title="Teams" sub="Offense, line, play-caller and schedule context from your Mastersheet. Ranks: 1 = best (for SOS, 1 = hardest). Click a team for tendencies." />
      {!model ? <NoModel /> : (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full min-w-[1100px] text-[13px]">
            <thead className="bg-panel-2 text-[12px] text-muted">
              <tr>
                <SortTh label="Team" {...props("team")} align="left" className={cx(th, "pl-4 text-left")} />
                <SortTh label="Off. play-caller" {...props("oc_name")} align="left" className={cx(th, "text-left")} />
                <SortTh label="OC rank" {...props("oc")} className={th} />
                <SortTh label="Pace" {...props("pace")} className={th} title="Pace rank (1 = fastest)" />
                <SortTh label="Pass rate" {...props("pass")} className={th} title="Neutral-situation pass rate, OC's latest season" />
                <SortTh label="PROE" {...props("proe")} className={th} title="Pass rate over expected" />
                <SortTh label="Plays/G" {...props("plays")} className={th} />
                <SortTh label="Pts/G" {...props("ppg")} className={th} />
                <SortTh label="OL" {...props("ol")} className={th} title="Offensive line rank" />
                <SortTh label="Skill" {...props("rooms")} className={th} title="Overall skill-room rank" />
                <SortTh label="WR" {...props("wr")} className={th} />
                <SortTh label="RB" {...props("rb")} className={th} />
                <SortTh label="TE" {...props("te")} className={th} />
                <SortTh label="Def. PC" {...props("dc")} className={th} title="Defensive play-caller rank (1 = best defense)" />
                <SortTh label="SOS" {...props("sos")} className={cx(th, "pr-4")} title="Strength of schedule (1 = hardest)" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((t) => (
                <Fragment key={t.abbr}>
                  <tr onClick={() => setOpen(open === t.abbr ? null : t.abbr)} className={cx("cursor-pointer hover:bg-panel-2/60", open === t.abbr && "bg-panel-2/40")}>
                    <td className={cx(td, "pl-4 text-left")}><TeamCell abbr={t.abbr} /></td>
                    <td className={cx(td, "text-left")}><span className="whitespace-nowrap text-fg">{t.oc?.name ?? "—"}</span></td>
                    <td className={td}><Rank n={t.oc?.rank} /></td>
                    <td className={td}><Rank n={t.oc?.paceRank} /></td>
                    <td className={td}>{pct(t.pace?.passRate)}</td>
                    <td className={cx(td, (t.pace?.proe ?? 0) > 0 ? "text-pos" : "text-fg")}>{signed(t.pace?.proe)}</td>
                    <td className={td}>{n1(t.pace?.plays)}</td>
                    <td className={td}>{n1(t.pace?.ppg)}</td>
                    <td className={td}><Rank n={t.olRank} /></td>
                    <td className={td}><Rank n={t.rooms?.overall} /></td>
                    <td className={td}><Rank n={t.rooms?.wr} /></td>
                    <td className={td}><Rank n={t.rooms?.rb} /></td>
                    <td className={td}><Rank n={t.rooms?.te} /></td>
                    <td className={td}><Rank n={t.dc?.rank} /></td>
                    <td className={cx(td, "pr-4")}><Rank n={t.sos?.rank} invert /></td>
                  </tr>
                  {open === t.abbr && <tr><td colSpan={15} className="border-t border-line bg-panel-2/30 p-0"><Detail t={t} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

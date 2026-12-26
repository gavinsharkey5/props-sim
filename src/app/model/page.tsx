"use client";
import { Fragment, useState } from "react";
import { useModel } from "@/lib/model/useModel";
import { pct } from "@/lib/model/lookup";
import type { MTeam } from "@/lib/model/types";
import { SortTh, useSort } from "@/components/sortable";
import { ModelHeader, NoModel, RankChip, nflTeam } from "@/components/model/common";
import { TeamLogo, cx } from "@/components/ui";

const n1 = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toFixed(d));
const signed = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`);

function Item({ k, v, title }: { k: string; v: React.ReactNode; title?: string }) {
  return <div title={title} className="flex items-baseline justify-between gap-4 border-t border-line/60 py-1.5"><span className="shrink-0 text-muted">{k}</span><span className="text-right font-medium tabular-nums text-fg">{v}</span></div>;
}

function Group({ title, note, children }: { title: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-[14px] font-semibold text-strong">{title}</h3>
      {children}
      {note && <p className="mt-2 text-[12.5px] text-dim">{note}</p>}
    </div>
  );
}

function Detail({ t }: { t: MTeam }) {
  const oc = t.oc?.name ?? "play-caller";
  return (
    <div className="grid gap-x-10 gap-y-6 p-4 text-[13px] sm:p-5 md:grid-cols-3">
      <Group title={`Passing under ${oc}`} note={t.pass?.example && <>Peak: {t.pass.example}</>}>
        <Item k="Top target's share" v={pct(t.pass?.topShare)} />
        <Item k="Year-to-year swing" v={pct(t.pass?.topConsist)} title="Standard deviation of the top target's share. Lower means he feeds his top target the same share every year." />
        <Item k="Top 3 targets' share" v={pct(t.pass?.top3)} />
        <Item k="WR1 / TE1 share" v={`${pct(t.pass?.wr1)} / ${pct(t.pass?.te1)}`} />
        <Item k="All TEs / all RBs" v={`${pct(t.pass?.teGroup)} / ${pct(t.pass?.rbGroup)}`} />
        <Item k="Seasons calling plays" v={t.pass?.seasons ?? "—"} />
      </Group>
      <Group title="Run game" note={t.rush?.example && <>Peak: {t.rush.example}</>}>
        <Item k="Lead back's carries" v={pct(t.rush?.leadShare)} />
        <Item k="Second back's carries" v={pct(t.rush?.rank2)} />
        <Item k="Lead back inside the 5" v={pct(t.rush?.inside5)} />
        <Item k="QB designed runs" v={pct(t.rush?.qbRun)} />
        <Item k="Neutral run rate" v={pct(t.rush?.neutralRush)} title="How often they run when the score is close" />
        <Item k="Lead back yards per carry" v={n1(t.rush?.ypc, 2)} />
      </Group>
      <Group title="Players and schedule" note={t.pace && <>Pace, pass rate, plays and points are from {oc}&apos;s {t.pace.season} season ({t.pace.team}).</>}>
        <Item k="WRs" v={t.rooms?.topWR || "—"} />
        <Item k="RBs" v={t.rooms?.topRB || "—"} />
        <Item k="TEs" v={t.rooms?.topTE || "—"} />
        <Item k="Skill score" v={n1(t.rooms?.score)} />
        <Item k="Weeks 15–17" v={t.sos?.opps || "—"} />
      </Group>
    </div>
  );
}

const H = "px-1.5 pb-2.5 pt-1 text-center font-medium";
const D = "border-t border-line/60 px-1.5 py-2 text-center tabular-nums";
const FIRST = "sticky left-0 z-[1]"; // the team stays put when the table scrolls sideways
const BG = (on: boolean) => (on ? "bg-panel-2" : "bg-panel group-hover:bg-panel-2");
const EDGE = "border-l border-l-line/60"; // starts a column group

export default function ModelTeams() {
  const { model } = useModel();
  const teams = Object.values(model?.teams ?? {}).sort((a, b) => a.abbr.localeCompare(b.abbr));
  const [open, setOpen] = useState<string | null>(null);
  const { sorted, props } = useSort(teams, {
    team: (t) => t.abbr, oc: (t) => t.oc?.rank, oc_name: (t) => t.oc?.name, pace: (t) => t.oc?.paceRank, pass: (t) => t.pace?.passRate, proe: (t) => t.pace?.proe,
    plays: (t) => t.pace?.plays, ppg: (t) => t.pace?.ppg, ol: (t) => t.olRank, rooms: (t) => t.rooms?.overall, wr: (t) => t.rooms?.wr, rb: (t) => t.rooms?.rb, te: (t) => t.rooms?.te,
    dc: (t) => t.dc?.rank, sos: (t) => t.sos?.rank,
  }, ["team", "oc_name", "oc", "pace", "ol", "rooms", "wr", "rb", "te", "dc", "sos"]); // ranks start with 1 on top
  return (
    <div className="mx-auto max-w-[1400px] space-y-5 pb-6 pt-2">
      <ModelHeader title="NFL Teams" sub="Ranks from your Mastersheet. 1 is best, except Schedule, where 1 is hardest. Select a team for more." />
      {!model ? <NoModel /> : (
        <div className="overflow-auto rounded-xl bg-panel lg:max-h-[calc(100dvh-215px)]">
          <table className="w-full min-w-[980px] border-separate border-spacing-0 text-[13.5px]">
            <thead className="sticky top-0 z-10 bg-panel text-[12.5px] text-muted">
              <tr className="text-[12px] text-dim">
                <th className={cx(FIRST, "bg-panel")} /><th className="hidden sm:table-cell" />
                <th colSpan={6} className={cx(EDGE, "pt-3 font-medium")}>Offense</th>
                <th colSpan={5} className={cx(EDGE, "pt-3 font-medium")}>Players</th>
                <th colSpan={2} className={cx(EDGE, "pt-3 font-medium")}>Defense and schedule</th>
              </tr>
              <tr>
                <SortTh quiet label="Team" {...props("team")} align="left" className={cx(H, FIRST, "bg-panel pl-4 !text-left")} />
                <SortTh quiet label="Play-caller" {...props("oc_name")} align="left" className={cx(H, "hidden !text-left sm:table-cell")} />
                <SortTh quiet label="Caller" {...props("oc")} className={cx(H, EDGE)} title="Offensive play-caller rank (1 = best)" />
                <SortTh quiet label="Pace" {...props("pace")} className={H} title="Pace rank (1 = fastest)" />
                <SortTh quiet label="Pass %" {...props("pass")} className={H} title="Pass rate when the score is close, from the play-caller's latest season" />
                <SortTh quiet label="PROE" {...props("proe")} className={H} title="Pass rate over expected, in points" />
                <SortTh quiet label="Plays" {...props("plays")} className={H} title="Plays per game" />
                <SortTh quiet label="Points" {...props("ppg")} className={H} title="Points per game" />
                <SortTh quiet label="O-line" {...props("ol")} className={cx(H, EDGE)} title="Offensive line rank (1 = best)" />
                <SortTh quiet label="Skill" {...props("rooms")} className={H} title="Overall rank of the WRs, RBs and TEs (1 = best)" />
                <SortTh quiet label="WR" {...props("wr")} className={H} title="Wide receiver rank (1 = best)" />
                <SortTh quiet label="RB" {...props("rb")} className={H} title="Running back rank (1 = best)" />
                <SortTh quiet label="TE" {...props("te")} className={H} title="Tight end rank (1 = best)" />
                <SortTh quiet label="Defense" {...props("dc")} className={cx(H, EDGE)} title="Defensive play-caller rank (1 = best defense)" />
                <SortTh quiet label="Schedule" {...props("sos")} className={H} title="Strength of schedule (1 = hardest, so 1 is red)" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((t) => {
                const on = open === t.abbr;
                const team = nflTeam(t.abbr);
                return (
                  <Fragment key={t.abbr}>
                    <tr onClick={() => setOpen(on ? null : t.abbr)} className="group cursor-pointer">
                      <td className={cx(D, FIRST, BG(on), "pl-4 !text-left")}>
                        <button aria-expanded={on} title={team?.name} className="flex items-center gap-2.5 text-left">
                          <TeamLogo team={team} size={26} />
                          <span className="min-w-0">
                            <span className="block font-semibold text-strong">{t.abbr}</span>
                            <span className="block max-w-[92px] truncate text-[12px] text-muted sm:hidden">{t.oc?.name}</span>
                          </span>
                        </button>
                      </td>
                      <td className={cx(D, BG(on), "hidden whitespace-nowrap !text-left text-fg sm:table-cell")}>{t.oc?.name ?? "—"}</td>
                      <td className={cx(D, BG(on), EDGE)}><RankChip n={t.oc?.rank} /></td>
                      <td className={cx(D, BG(on))}><RankChip n={t.oc?.paceRank} /></td>
                      <td className={cx(D, BG(on))}>{pct(t.pace?.passRate)}</td>
                      <td className={cx(D, BG(on))}>{signed(t.pace?.proe)}</td>
                      <td className={cx(D, BG(on))}>{n1(t.pace?.plays)}</td>
                      <td className={cx(D, BG(on))}>{n1(t.pace?.ppg)}</td>
                      <td className={cx(D, BG(on), EDGE)}><RankChip n={t.olRank} /></td>
                      <td className={cx(D, BG(on))}><RankChip n={t.rooms?.overall} /></td>
                      <td className={cx(D, BG(on))}><RankChip n={t.rooms?.wr} /></td>
                      <td className={cx(D, BG(on))}><RankChip n={t.rooms?.rb} /></td>
                      <td className={cx(D, BG(on))}><RankChip n={t.rooms?.te} /></td>
                      <td className={cx(D, BG(on), EDGE)}><RankChip n={t.dc?.rank} /></td>
                      <td className={cx(D, BG(on))}><RankChip n={t.sos?.rank} invert /></td>
                    </tr>
                    {on && <tr><td colSpan={15} className="bg-panel-2 p-0"><div className="sticky left-0 w-[calc(100vw-24px)] sm:static sm:w-auto"><Detail t={t} /></div></td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

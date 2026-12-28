"use client";
import { ord, pct, playerModel, rankTone } from "@/lib/model/lookup";
import { useModel } from "@/lib/model/useModel";
import Link from "next/link";
import type { Team } from "@/lib/types";
import { TeamMark, cx } from "../ui";

/** Model context card for the player page (NFL WR/RB/TE in the Mastersheet). */
export default function ModelPanel({ name, team, pos, opp, teams }: { name: string; team: string; pos?: string; opp?: string; teams: [own: Team, opp: Team] }) {
  const { model } = useModel();
  const pm = playerModel(model, name, team, pos, opp);
  if (!pm) return null;
  const { p, team: t, opp: o, role, usual } = pm;
  const Row = ({ k, v, cls, title }: { k: React.ReactNode; v: React.ReactNode; cls?: string; title?: string }) => (
    <div title={title} className="flex items-baseline justify-between gap-3 py-1 text-[13.5px]"><span className="text-muted">{k}</span><span className={cx("tabular-nums", cls ?? "text-fg")}>{v}</span></div>
  );
  return (
    <section className="rounded-xl bg-panel p-5">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[16px] font-semibold text-strong">Your Mastersheet</h2>
        <Link href="/model" className="text-[13px] text-muted hover:text-fg hover:underline">All Teams</Link>
      </div>
      <div className="mb-3 flex items-center gap-4">
        <div>
          <div className={cx("text-3xl font-bold tabular-nums", (p.talent ?? 0) >= 75 ? "text-pos" : "text-strong")}>{p.talent?.toFixed(0) ?? "—"}</div>
          <div className="text-[12px] text-muted">Talent</div>
        </div>
        <div className="text-[13px] leading-relaxed text-muted">
          {p.pos} #{p.posRank} · {role} <TeamMark team={teams[0]} size={16} />{p.rookie ? " · Rookie" : ""}<br />
          Madden {p.madden ?? "—"} · Age {p.age?.toFixed(1) ?? "—"}
        </div>
      </div>
      <Row k="Target share (24–25)" v={pct(p.tgtShare)} />
      <Row k="EPA per opportunity" v={p.epa?.toFixed(3) ?? "—"} />
      <Row k="Production / efficiency" v={`${p.prod?.toFixed(0) ?? "—"} / ${p.eff?.toFixed(0) ?? "—"}`} />
      {p.gamesMissed != null && <Row k="Games missed (24–25)" v={p.gamesMissed} cls={p.gamesMissed >= 6 ? "text-warn" : undefined} />}
      <div className="my-2 border-t border-line" />
      <Row k="Play-caller" v={<>{t?.oc?.name ?? "—"} <span className={rankTone(t?.oc?.rank)}>{ord(t?.oc?.rank)}</span></>} />
      {usual && <Row k={`OC's usual ${usual.label.replace(" for ", " · ")}`} v={pct(usual.value)} cls="font-semibold text-fg" />}
      <Row k="#1 target share (OC avg)" v={pct(t?.pass?.topShare)} />
      <Row k="Pace / pass rate" v={<><span className={rankTone(t?.oc?.paceRank)}>{ord(t?.oc?.paceRank)}</span> · {pct(t?.pace?.passRate, 0)}</>} />
      <Row k="Offensive line" v={ord(t?.olRank)} cls={rankTone(t?.olRank)} />
      {o && <>
        <div className="my-2 border-t border-line" />
        <Row k={<span className="inline-flex items-center gap-1.5"><TeamMark team={teams[1]} size={16} />DC</span>} v={<>{o.dc?.name ?? "—"} <span className={rankTone(33 - (o.dc?.rank ?? 16))}>{ord(o.dc?.rank)}</span></>} title="Opposing defensive play-caller (1 = toughest)" />
      </>}
    </section>
  );
}

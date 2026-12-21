"use client";
import { ord, pct, playerModel, rankTone } from "@/lib/model/lookup";
import { useModel } from "@/lib/model/useModel";
import Link from "next/link";
import { cx } from "../ui";

/** Model context card for the player page (NFL WR/RB/TE in the Mastersheet). */
export default function ModelPanel({ name, team, pos, opp }: { name: string; team: string; pos?: string; opp?: string }) {
  const { model } = useModel();
  const pm = playerModel(model, name, team, pos, opp);
  if (!pm) return null;
  const { p, team: t, opp: o, role, usual } = pm;
  const Row = ({ k, v, cls, title }: { k: string; v: React.ReactNode; cls?: string; title?: string }) => (
    <div title={title} className="flex items-baseline justify-between gap-3 py-[3px] text-[13px]"><span className="text-dim">{k}</span><span className={cx("tabular-nums", cls ?? "text-fg")}>{v}</span></div>
  );
  return (
    <section className="rounded-xl border border-line bg-panel p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="font-semibold">Model</div>
        <Link href="/model" className="text-[12px] text-dim hover:text-fg">All teams →</Link>
      </div>
      <div className="mb-3 flex items-center gap-4">
        <div>
          <div className={cx("text-3xl font-bold tabular-nums", (p.talent ?? 0) >= 75 ? "text-pos" : "text-strong")}>{p.talent?.toFixed(0) ?? "—"}</div>
          <div className="text-[11px] uppercase tracking-wide text-dim">Talent</div>
        </div>
        <div className="text-[12.5px] leading-relaxed text-muted">
          {p.pos} #{p.posRank} · {role} on {team}{p.rookie ? " · Rookie" : ""}<br />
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
        <Row k={`${o.abbr} defensive play-caller`} v={<>{o.dc?.name ?? "—"} <span className={rankTone(33 - (o.dc?.rank ?? 16))}>{ord(o.dc?.rank)}</span></>} title="1 = toughest defense" />
      </>}
    </section>
  );
}

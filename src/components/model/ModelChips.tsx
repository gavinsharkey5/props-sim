"use client";
import { ord, pct, playerModel, rankTone } from "@/lib/model/lookup";
import { useModel } from "@/lib/model/useModel";
import { cx } from "../ui";

/**
 * One compact line of model context for a player (NFL only): talent, role, what his OC usually gives that role,
 * his OL rank and the opposing defensive play-caller's rank. Renders nothing without a model or a match.
 */
export default function ModelChips({ name, team, pos, opp, className }: { name: string; team: string; pos?: string; opp?: string; className?: string }) {
  const { model } = useModel();
  const pm = playerModel(model, name, team, pos, opp);
  if (!pm) return null;
  const { p, team: t, opp: o, role, usual } = pm;
  const sep = <span className="text-dim/60">·</span>;
  return (
    <div className={cx("flex items-center gap-x-1.5 whitespace-nowrap text-[11.5px] text-dim", className)}>
      <span title={`Talent score (0-100) from your Mastersheet. ${p.pos} #${p.posRank}`}>Talent <b className={cx("font-semibold", (p.talent ?? 0) >= 75 ? "text-pos" : "text-fg")}>{p.talent?.toFixed(0) ?? "—"}</b></span>
      {sep}<span title="Depth role by talent on his team">{role}</span>
      {usual && <>{sep}<span title={`${t?.oc?.name ?? "His OC"}'s offenses: average ${usual.label}`}>OC {usual.label.startsWith("carry") ? "carries" : "tgts"} <b className="font-semibold text-fg">{pct(usual.value, 0)}</b></span></>}
      {t?.olRank != null && <>{sep}<span title="Offensive line rank (1 = best)">OL <b className={cx("font-semibold", rankTone(t.olRank))}>{ord(t.olRank)}</b></span></>}
      {o?.dc?.rank != null && <>{sep}<span title={`Opposing defensive play-caller ${o.dc.name} (1 = toughest)`}>vs D <b className={cx("font-semibold", rankTone(33 - o.dc.rank))}>{ord(o.dc.rank)}</b></span></>}
    </div>
  );
}

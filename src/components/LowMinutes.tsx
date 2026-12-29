"use client";
import { useEffect } from "react";
import type { EvalProp } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import { lowKey, lowStarterText, lowStarterTip, type LowStarters } from "@/lib/lowStarters";
import { setLow, useLow, useLowStarters } from "@/store/lineups";
import { IWarn } from "./icons";
import { InfoTip } from "./plays/common";
import { cx } from "./ui";

const NONE: Record<string, LowStarters> = {};
const keyOf = (e: EvalProp) => lowKey(e.game.id, e.team.abbr);

/** One line per team in `listed` whose starter is projected like a bench player. Also turns on the page's tags and details notes, so each page needs exactly one. */
export function LowMinutesLine({ slate, listed }: { slate: SlateBase; listed: EvalProp[] }) {
  const low = useLowStarters(slate);
  useEffect(() => { setLow(low); return () => setLow(NONE); }, [low]);
  const teams = Object.entries(low).filter(([k]) => listed.some((e) => keyOf(e) === k));
  if (!teams.length) return null;
  return (
    <div role="status" className="mt-3 text-[13px] text-muted">
      {teams.map(([k, l]) => <p key={k}><b className="font-semibold text-warn">{l.team}</b> {lowStarterText(l)}</p>)}
    </div>
  );
}

/** Warning triangle beside a player on one of those teams; hover or tap says what to watch out for. Clicks stay on it, so they don't also open or pick the row. */
export function LowMinutesTag({ e, className }: { e: EvalProp; className?: string }) {
  const l = useLow(keyOf(e));
  return l ? (
    <span className={cx("inline-flex align-middle", className)} onClick={(ev) => ev.stopPropagation()}>
      <InfoTip label={`${e.player.name}'s minutes`} text={lowStarterTip(l, e.player.name)} icon={<IWarn className="h-4 w-4" />} className="text-warn! hover:text-warn!" />
    </span>
  ) : null;
}

/** The reason in words, for the bet details. */
export function LowMinutesNote({ e }: { e: EvalProp }) {
  const l = useLow(keyOf(e));
  return l ? <p className="mt-3 text-[12.5px] text-warn">{lowStarterText(l)}</p> : null;
}

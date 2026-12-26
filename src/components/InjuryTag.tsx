"use client";
import { useNews } from "@/store/news";
import { injuryBadge, injuryText } from "@/lib/injury";
import type { Player } from "@/lib/types";
import { cx } from "./ui";

/** "Q" / "OUT" badge next to a player's name; `full` adds the injury in words. Renders nothing for a healthy player. */
export default function InjuryTag({ player, full, className }: { player: Player; full?: boolean; className?: string }) {
  const i = useNews((s) => s.injuries[player.sport]?.[player.id]);
  const [badge, cls] = i ? injuryBadge(i.status) : ["", ""];
  if (!i || !badge) return null;
  const text = injuryText(i);
  return (
    <span className={cx("whitespace-nowrap", className)} title={text} aria-label={text}>
      <span className={cx("inline-block rounded px-1.5 text-[10px] font-extrabold leading-[16px] tracking-wide", cls)}>{badge}</span>
      {full && <span className="ml-1.5 text-[12.5px] text-muted">{text}</span>}
    </span>
  );
}

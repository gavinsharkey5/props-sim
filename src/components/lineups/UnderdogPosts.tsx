import { fmtDay, fmtTime } from "@/components/ui";
import type { UnderdogPost } from "@/lib/data/underdog";

/** Underdog's posts with their times, each linking to X. `days` adds the day, for posts that can be from yesterday. */
export default function UnderdogPosts({ sport, posts, days }: { sport: "NBA" | "NFL"; posts: UnderdogPost[]; days?: boolean }) {
  if (!posts.length) return null;
  return (
    <div className="border-t border-line px-4 py-2.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-dim">Underdog {sport} on X</h3>
      <ul>
        {posts.map((p) => (
          <li key={p.id}>
            <a href={`https://x.com/Underdog${sport}/status/${p.id}`} target="_blank" rel="noopener noreferrer" className="flex gap-2.5 py-1 text-[13px] leading-snug text-fg hover:text-strong hover:underline">
              <span className={`${days ? "w-24" : "w-14"} shrink-0 whitespace-nowrap text-[12px] leading-[18px] text-dim`}>{days && `${fmtDay(p.at)} `}{fmtTime(p.at)}</span><span className="min-w-0">{p.text}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

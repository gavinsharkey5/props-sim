import { fmtDay, fmtTime } from "@/components/ui";
import type { UnderdogPost } from "@/lib/data/underdog";

/** Underdog's posts with their times, each linking to X. `days` adds the day, for posts that can be from yesterday; that longer time sits above the text on phones. */
export default function UnderdogPosts({ sport, posts, days }: { sport: "NBA" | "NFL"; posts: UnderdogPost[]; days?: boolean }) {
  if (!posts.length) return null;
  return (
    <div className="border-t border-line px-4 py-2.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-dim">Underdog {sport} on X</h3>
      <ul className={`mt-1 grid gap-x-3 ${days ? "gap-y-1 sm:grid-cols-[auto_1fr] sm:gap-y-0" : "grid-cols-[auto_1fr]"}`}>
        {posts.map((p) => (
          <li key={p.id} className="col-span-full grid grid-cols-subgrid">
            <a href={`https://x.com/Underdog${sport}/status/${p.id}`} target="_blank" rel="noopener noreferrer" className="col-span-full grid grid-cols-subgrid py-1 text-[13px] leading-snug text-fg hover:text-strong hover:underline">
              <span className="whitespace-nowrap text-[13px] font-semibold leading-snug text-strong">{days && `${fmtDay(p.at)} `}{fmtTime(p.at)}</span>
              <span className="min-w-0">{p.text}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

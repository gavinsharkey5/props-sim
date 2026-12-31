import type { Sport } from "@/lib/types";

/** The scheduled NBA run ends its file's name with "auto": projections-nba (12-31-2026, 5-49 PM) auto.csv. The archive and other devices keep that name. */
export const isAutoFile = (fileName?: string) => /\)[ _-]*auto(?: \(\d+\))?\.csv$/i.test(fileName ?? "");

type FileInfo = { id: string; sport: Sport; createdAt: string; fileName?: string; sample?: boolean; blend?: unknown };

export interface UploadInfo {
  /** the file in use, null for last-10 averages */
  using: { at: string; auto: boolean; blend: boolean } | null;
  /** today's automatic uploads, newest first (earlier days leave the browser overnight) */
  auto: string[];
}

export function uploadInfo(sets: FileInfo[], active: string | null | undefined, sport: Sport, today: (iso: string) => boolean): UploadInfo {
  const own = sets.filter((s) => s.sport === sport && !s.sample && today(s.createdAt));
  const cur = own.find((s) => s.id === active);
  return {
    using: cur ? { at: cur.createdAt, auto: isAutoFile(cur.fileName), blend: !!cur.blend } : null,
    auto: own.filter((s) => isAutoFile(s.fileName)).map((s) => s.createdAt).sort((a, b) => b.localeCompare(a)),
  };
}

/** "just now", "12 min ago", "2 hr ago" */
export function agoText(iso: string, now: number): string {
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} hr ago`;
}

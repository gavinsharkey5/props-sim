import type { ProjectionRow } from "@/store/app";
import type { Sport } from "@/lib/types";

export interface ArchiveEntry {
  id: string;
  sport: Sport;
  name: string;
  fileName?: string;
  uploadedAt: string; // when the file was uploaded to the site
  archivedAt: string;
  players: number;
  matched: number;
  stats: string[];
}

export interface ArchivedSet {
  id: string;
  sport: Sport;
  name: string;
  fileName?: string;
  uploadedAt: string;
  archivedAt: string;
  rows: ProjectionRow[];
}

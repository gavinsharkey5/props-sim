import type { ProjectionRow } from "@/store/app";
import type { Sport } from "@/lib/types";

export interface ArchiveEntry {
  id: string;
  sport: Sport;
  name: string;
  /** projections-nba (MM-DD-YYYY, h-mm PM).csv */
  fileName?: string;
  /** the file as it was uploaded (e.g. a RotoGrinders export) */
  sourceFile?: string;
  /** where double/triple-double chances came from */
  doubles?: "file" | "simulated" | "mixed";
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
  /** projections-nba (MM-DD-YYYY, h-mm PM).csv */
  fileName?: string;
  /** the file as it was uploaded (e.g. a RotoGrinders export) */
  sourceFile?: string;
  /** where double/triple-double chances came from */
  doubles?: "file" | "simulated" | "mixed";
  uploadedAt: string;
  archivedAt: string;
  rows: ProjectionRow[];
}

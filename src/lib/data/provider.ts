import type { BookGameLine, Prop, Slate, Sport } from "../types";
import { mockProvider } from "./mock";
import { oddsApiProvider } from "./oddsapi";
import type { GameDepth } from "../polymarket";
import type { HeldOdds } from "../paper/schedule";

export interface OddsMeta { provider?: string; lineHistory?: boolean /* getLineHistory has data */; creditsRemaining?: number; creditsUsed?: number; error?: string }

export type SlateBase = Omit<Slate, "props">;

/**
 * A data provider supplies schedule/stats (slowly changing) and odds (refreshed ~60s).
 * Swap implementations via DATA_PROVIDER env var. Only "mock" ships today; a real provider
 * (e.g. The Odds API for prices + a stats feed for game logs) implements the same interface.
 */
export interface DataProvider {
  name: string;
  getSlate(sport: Sport): Promise<SlateBase>;
  getOdds(sport: Sport): Promise<{ updatedAt: string; props: Prop[]; gameAt?: Record<string, number>; gameLines?: Record<string, BookGameLine[]>; meta?: OddsMeta }>;
  /** Force-refresh cached odds (live providers only). */
  refresh?(sport: Sport): Promise<OddsMeta>;
  /** When live odds were last pulled (ms), shared across server instances. */
  builtAt?(sport: Sport): Promise<number | null>;
  /** The odds already saved for a sport, without pulling new ones (live providers only). */
  held?(sport: Sport): Promise<HeldOdds | null>;
  /** Re-pull a single game's odds now (live providers only). */
  refreshGame?(sport: Sport, gameId: string): Promise<{ at: number; meta: OddsMeta }>;
  /** When a game's odds were last pulled (ms). */
  gameAt?(sport: Sport, gameId: string): Promise<number | null>;
  /** Money available at Polymarket for one game, and how many seconds that answer lasts (live providers only). */
  getDepth?(sport: Sport, gameId: string): Promise<{ depth: GameDepth; seconds: number }>;
  getLineHistory(sport: Sport, propId: string, book: string): Promise<{ t: string; over: number | null; under?: number | null }[]>;
  /** Optional: a sample projections CSV for demos. */
  sampleProjectionsCsv?(sport: Sport): Promise<string>;
}

export function getProvider(): DataProvider {
  const name = process.env.DATA_PROVIDER ?? (process.env.ODDS_API_KEY ? "oddsapi" : "mock");
  return name === "oddsapi" ? oddsApiProvider : mockProvider;
}

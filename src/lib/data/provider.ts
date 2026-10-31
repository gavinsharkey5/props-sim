import type { Prop, Slate, Sport } from "../types";
import { mockProvider } from "./mock";

export type SlateBase = Omit<Slate, "props">;

/**
 * A data provider supplies schedule/stats (slowly changing) and odds (refreshed ~60s).
 * Swap implementations via DATA_PROVIDER env var. Only "mock" ships today; a real provider
 * (e.g. The Odds API for prices + a stats feed for game logs) implements the same interface.
 */
export interface DataProvider {
  name: string;
  getSlate(sport: Sport): Promise<SlateBase>;
  getOdds(sport: Sport): Promise<{ updatedAt: string; props: Prop[] }>;
  getLineHistory(sport: Sport, propId: string, book: string): Promise<{ t: string; over: number | null; under?: number | null }[]>;
  /** Optional: a sample projections CSV for demos. */
  sampleProjectionsCsv?(sport: Sport): Promise<string>;
}

export function getProvider(): DataProvider {
  const name = process.env.DATA_PROVIDER ?? "mock";
  switch (name) {
    case "mock":
    default:
      return mockProvider;
  }
}

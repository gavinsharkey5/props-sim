import type { NflPosition, NflStat } from "./engine";

/** site market key -> simulator stat + which side (count or yards) the market is */
const MARKET_MAP: Record<string, { stat: NflStat; view: "yards" | "count" }> = {
  pass_yds: { stat: "Passing", view: "yards" }, pass_cmp: { stat: "Passing", view: "count" },
  rec_yds: { stat: "Receiving", view: "yards" }, rec: { stat: "Receiving", view: "count" },
  rush_yds: { stat: "Rushing", view: "yards" }, rush_att: { stat: "Rushing", view: "count" },
};
const PROJ_KEYS: Record<NflStat, [string, string]> = { Passing: ["pass_cmp", "pass_yds"], Receiving: ["rec", "rec_yds"], Rushing: ["rush_att", "rush_yds"] };

export function nflPosition(pos: string): NflPosition {
  const p = pos.toUpperCase();
  return p === "QB" || p === "TE" || p === "RB" ? p : p === "FB" ? "RB" : "WR";
}

/** Deep link into /simulator?sport=NFL prefilled from a player's projections and a market (yards or count markets only). */
export function nflSimulatorHref(o: { name?: string; pos: string; values?: Record<string, number>; market: string; line?: number; over?: number; under?: number }): string | null {
  const m = MARKET_MAP[o.market];
  if (!m || !o.values) return null;
  const [ck, yk] = PROJ_KEYS[m.stat];
  const count = o.values[ck], yards = o.values[yk];
  if (!(count > 0) || !(yards > 0)) return null;
  let pos = nflPosition(o.pos);
  if (m.stat === "Passing") pos = "QB";
  else if (m.stat === "Rushing") pos = "RB";
  else if (pos === "QB") pos = "RB";
  const p = new URLSearchParams({ sport: "NFL", pos, stat: m.stat, count: String(Math.round(count * 100) / 100), yards: String(Math.round(yards * 10) / 10), view: m.view });
  if (o.line != null) p.set("line", String(o.line));
  if (o.over != null) p.set("over", String(o.over));
  if (o.under != null) p.set("under", String(o.under));
  if (o.name) p.set("name", o.name);
  return `/simulator?${p.toString()}`;
}

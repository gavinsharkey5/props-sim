import Papa from "papaparse";
import { generateSlate, tickProps, lineHistory } from "../mock/generate";
import { rng, hashStr } from "../dist";
import { STATS } from "../markets";
import { mockGameLines } from "./mockGameLines";
import type { DataProvider, SlateBase } from "./provider";
import type { Sport } from "../types";

function base(sport: Sport): SlateBase {
  const { slate } = generateSlate(sport);
  // only ship teams/players that are on the slate
  const live = new Set(slate.games.flatMap((g) => [g.homeId, g.awayId]));
  const players = Object.fromEntries(Object.entries(slate.players).filter(([, p]) => live.has(p.teamId)));
  const logs = Object.fromEntries(Object.keys(players).map((id) => [id, slate.logs[id]]));
  const { props: _props, ...rest } = slate;
  void _props;
  return { ...rest, players, logs };
}

export const mockProvider: DataProvider = {
  name: "mock",
  async getSlate(sport) {
    return base(sport);
  },
  async getOdds(sport) {
    const { slate } = generateSlate(sport);
    const tick = Math.floor(Date.now() / 60000);
    return { updatedAt: new Date(tick * 60000).toISOString(), props: tickProps(slate.props, tick), gameLines: mockGameLines(slate.games, tick), meta: { lineHistory: true } };
  },
  async getLineHistory(sport, propId, book) {
    const { slate } = generateSlate(sport);
    const prop = slate.props.find((p) => p.id === propId);
    const b = prop?.books.find((x) => x.book === book);
    return lineHistory(propId, book, b?.over ?? null);
  },
  async sampleProjectionsCsv(sport) {
    const { slate, trueMeans } = generateSlate(sport);
    const r = rng(hashStr(`proj|${sport}|${slate.updatedAt.slice(0, 10)}`));
    const stats = STATS[sport].map((s) => s.key);
    const rows = slate.games.flatMap((g) =>
      Object.values(slate.players)
        .filter((p) => p.teamId === g.homeId || p.teamId === g.awayId)
        .map((p) => {
          const tm = trueMeans[p.id] ?? {};
          const opp = slate.teams[p.teamId === g.homeId ? g.awayId : g.homeId].abbr;
          const row: Record<string, string | number> = { Player: p.name, Team: slate.teams[p.teamId].abbr, Opp: opp, Pos: p.pos };
          for (const k of stats) {
            if (tm[k] == null) continue;
            // a "projection source" that is right on average but noisy
            const v = tm[k] * (1 + (r() - 0.5) * 0.08);
            row[k] = +v.toFixed(k.includes("yds") || k.includes("long") ? 1 : 2);
          }
          return row;
        }),
    );
    return Papa.unparse(rows, { columns: ["Player", "Team", "Opp", "Pos", ...stats] });
  },
};

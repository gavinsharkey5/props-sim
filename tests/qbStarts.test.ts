import { describe, expect, it } from "vitest";
import { parseStarts, type Qbs } from "@/lib/data/starts";
import { onlyStarts } from "@/lib/starts";
import type { GameLog } from "@/lib/types";

const qbs: Qbs = { A: { espn: "1", pfr: "a", from: 2020 }, B: { espn: "2", pfr: "b", from: 2020 }, C: { espn: "3", pfr: "c", from: 2020 } };
const row = (gameday: string, home: string, away: string, score = "20") => ({ game_id: gameday, espn: "9", gameday, home_team: "H", away_team: "W", home_qb_id: home, away_qb_id: away, home_score: score, away_score: score });
const snap = (game_id: string, team: string, pfr: string, n: number, position = "QB") => ({ game_id, team, pfr_player_id: pfr, offense_snaps: String(n), position });
const g = (date: string): GameLog => ({ date, season: 2026, oppId: "NFL-BUF", home: true, stats: {} });

describe("quarterback starts", () => {
  it("takes the schedule's starter when he played, even if a backup played more", () => {
    const s = parseStarts([row("2026-12-20", "A", "B", "0")], [snap("2026-12-20", "H", "a", 5), snap("2026-12-20", "H", "c", 60), snap("2026-12-20", "W", "b", 65)], qbs);
    expect(s).toEqual({ dates: { 1: ["2026-12-20"], 2: ["2026-12-20"] }, through: "2026-12-20", doubts: [{ key: "2026-12-20 H", event: "9", home: true }] });
  });
  it("gives the start to whoever played most when the schedule's starter sat out", () => {
    const s = parseStarts([row("2026-12-20", "A", "B")], [snap("2026-12-20", "H", "c", 60), snap("2026-12-20", "H", "x", 62, "WR"), snap("2026-12-20", "W", "b", 65)], qbs);
    expect(s.dates).toEqual({ 2: ["2026-12-20"], 3: ["2026-12-20"] });
  });
  it("goes by ESPN's starters when the schedule is in doubt, even if it lists two", () => {
    const games = [row("2026-12-20", "A", "B")], snaps = [snap("2026-12-20", "H", "a", 13), snap("2026-12-20", "H", "c", 39), snap("2026-12-20", "W", "b", 65)];
    expect(parseStarts(games, snaps, qbs, { "2026-12-20 H": ["3", "77"] }).dates).toEqual({ 2: ["2026-12-20"], 3: ["2026-12-20"] });
    expect(parseStarts(games, snaps, qbs, { "2026-12-20 H": ["1", "3"] }).dates).toEqual({ 1: ["2026-12-20"], 2: ["2026-12-20"], 3: ["2026-12-20"] });
  });
  it("finds a starter who left after one snap, when asked to look closely", () => {
    const games = [row("2026-01-04", "C", "B")], snaps = [snap("2026-01-04", "H", "a", 1), snap("2026-01-04", "H", "c", 74), snap("2026-01-04", "W", "b", 65)];
    expect(parseStarts(games, snaps, qbs).doubts).toEqual([]);
    expect(parseStarts(games, snaps, qbs, {}, true).doubts.map((d) => d.key)).toEqual(["2026-01-04 H"]);
    expect(parseStarts(games, snaps, qbs, { "2026-01-04 H": ["1"] }, true).dates).toEqual({ 1: ["2026-01-04"], 2: ["2026-01-04"] });
  });
  it("skips games still to be played and games with no snap counts yet", () => {
    expect(parseStarts([row("2026-12-27", "A", "B"), row("2027-01-03", "A", "B", "")], [], qbs)).toEqual({ dates: {}, through: "", doubts: [] });
  });
  it("trusts the schedule for seasons before snap counts", () => {
    expect(parseStarts([row("2010-12-20", "A", "B")], null, qbs).dates).toEqual({ 1: ["2010-12-20"], 2: ["2010-12-20"] });
  });
  it("leaves out games he came off the bench in, and says when one is too new to know", () => {
    const starts = { dates: ["2026-12-20"], through: "2026-12-27" };
    expect(onlyStarts([g("2026-12-20"), g("2026-12-27")], starts)).toEqual({ games: [g("2026-12-20")], waiting: false });
    expect(onlyStarts([g("2026-12-28")], starts)).toEqual({ games: [], waiting: true });
  });
});

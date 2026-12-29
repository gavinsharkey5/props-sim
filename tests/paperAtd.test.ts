import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { gradeBets } from "@/lib/paper/server";
import type { PaperBet } from "@/lib/paper/types";

const atd = (playerId: string): PaperBet => ({
  id: playerId, kind: "main", sport: "NFL", date: "2026-12-27", loggedAt: "", market: "anytime_td", side: "over", line: 0.5, playerId, player: playerId, team: "DET", opp: "NYG",
  start: "2026-12-27T18:00:00Z", book: "fanduel", odds: 200, prob: 0.4, edge: 0.01, stake: 30, proj: {}, status: "open",
});
const teams = [{ team: { id: "8", abbreviation: "DET" } }, { team: { id: "19", abbreviation: "NYG" } }];
const espn = (roster: boolean) => vi.stubGlobal("fetch", async (url: string) => {
  if (url.includes("/roster")) return roster ? Response.json({ entries: [{ playerId: 1 }, { playerId: 2 }, { playerId: 3, didNotPlay: true }] }) : new Response("", { status: 500 });
  if (url.includes("/summary")) return Response.json({ boxscore: { players: [{ statistics: [{ name: "receiving", keys: ["receptions", "receivingYards", "receivingTouchdowns"], athletes: [{ athlete: { id: "1" }, stats: ["3", "40", "1"] }] }] }] } });
  return Response.json({ events: [{ id: "9", status: { type: { state: "post" } }, competitions: [{ competitors: teams }] }] });
});
afterEach(() => vi.unstubAllGlobals());

it("grades Anytime TD: scored wins, played without a stat loses, didn't play is void", async () => {
  espn(true);
  const bets = ["NFL-1", "NFL-2", "NFL-3"].map(atd);
  await gradeBets(bets, new Date("2026-12-28T00:00:00Z"));
  expect(bets.map((b) => [b.status, b.profit])).toEqual([["won", 60], ["lost", -30], ["void", 0]]);
});
it("waits when it can't tell yet who played", async () => {
  espn(false);
  const bets = ["NFL-1", "NFL-2"].map(atd);
  await gradeBets(bets, new Date("2026-12-28T00:00:00Z"));
  expect(bets.map((b) => b.status)).toEqual(["won", "open"]);
});

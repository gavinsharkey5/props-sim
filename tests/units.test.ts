import { expect, it } from "vitest";
import { shareOf, suggestedUnits } from "@/lib/units";

it("suggests 1 unit per sport from the bankroll", () => {
  expect(suggestedUnits(4000)).toEqual({ NBA: 30, NFL: 20, CFB: 20 });
  expect(suggestedUnits(50)).toEqual({ NBA: 1, NFL: 1, CFB: 1 });
});
it("shows a stake as a share of the bankroll", () => {
  expect([shareOf(30, 4000), shareOf(20, 3000), shareOf(20, 0)]).toEqual(["0.75%", "0.67%", "–"]);
});

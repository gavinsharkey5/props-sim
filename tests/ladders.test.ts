import { describe, expect, it } from "vitest";
import { byPlayer, type Ladder } from "@/components/Ladders";
import { legText, type Leg } from "@/components/ParlayBoard";

const ladder = (id: string, key: string) => ({ r: { e: { player: { id }, market: { key } } }, rungs: [], score: 0 }) as unknown as Ladder;

describe("ladders and parlay labels", () => {
  it("keeps a player's markets together at the spot of their first one", () => {
    const out = byPlayer([ladder("A", "rec_yds"), ladder("B", "rush_yds"), ladder("A", "receptions")]);
    expect(out.map((g) => g.map((l) => `${l.r.e.player.id}:${l.r.e.market.key}`))).toEqual([["A:rec_yds", "A:receptions"], ["B:rush_yds"]]);
  });
  it("shortens over and under in parlay legs, and leaves Anytime TD alone", () => {
    const leg = (label: string, name: string, binary = false) => ({ label, e: { market: { label: name, binary } } }) as unknown as Leg;
    expect(legText(leg("o78.5 REC YDS", "Receiving Yards"))).toBe("o78.5 Receiving Yards");
    expect(legText(leg("u8.5 REC", "Receptions"))).toBe("u8.5 Receptions");
    expect(legText(leg("Anytime TD", "Anytime TD", true))).toBe("Anytime TD");
  });
});

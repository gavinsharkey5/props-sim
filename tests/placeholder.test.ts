import { describe, expect, it } from "vitest";
import { placeholderOvers } from "@/lib/placeholder";
import { espnHeadshot } from "@/lib/headshot";

const q = (book: string, line: number, over: number | null) => ({ book, line, over });
const bad = (list: ReturnType<typeof q>[]) => [...placeholderOvers(list)].map((x) => `${x.book} ${x.line}`);

describe("placeholderOvers", () => {
  it("drops a -9500 no other book posts, judged by easier lines (Goff rush yards, 2026-12-30)", () => {
    expect(bad([q("thescore", 2.5, 100), q("fanduel", 4.5, 154), q("prophetx", 5.5, -9500), q("kalshi", 9.5, 351)])).toEqual(["prophetx 5.5"]);
  });
  it("drops it at a line other books post too", () => {
    expect(bad([q("fanduel", 21.5, -110), q("caesars", 21.5, -115), q("prophetx", 21.5, -9500)])).toEqual(["prophetx 21.5"]);
  });
  it("keeps real favorites on easy lines", () => {
    expect(bad([q("prophetx", 0.5, -9500), q("fanduel", 4.5, 154), q("caesars", 4.5, 150)])).toEqual([]);
  });
  it("keeps a price when only one other book disagrees, since either could be wrong", () => {
    expect(bad([q("fanduel", 4.5, 154), q("prophetx", 5.5, -9500)])).toEqual([]);
    expect(bad([q("fanduel", 4.5, 154), q("fanduel", 3.5, 120), q("prophetx", 5.5, -9500)])).toEqual([]);
  });
  it("keeps good long prices and skips missing ones", () => {
    expect(bad([q("fanduel", 5.5, -110), q("caesars", 5.5, -115), q("novig", 5.5, 300), q("kalshi", 5.5, null)])).toEqual([]);
  });
});

describe("espnHeadshot", () => {
  it("builds the photo from our id", () => {
    expect(espnHeadshot("NBA-4431678")).toBe("https://a.espncdn.com/i/headshots/nba/players/full/4431678.png");
    expect(espnHeadshot("NFL-3046779")).toBe("https://a.espncdn.com/i/headshots/nfl/players/full/3046779.png");
    expect(espnHeadshot("CFB-1")).toBeUndefined();
    expect(espnHeadshot("someone")).toBeUndefined();
  });
});

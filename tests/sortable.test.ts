import { describe, expect, it } from "vitest";
import { cmp, oddsKey, sortRows } from "@/components/sortable";

describe("table sorting", () => {
  const rows = [{ n: "b", v: 2, o: -110 }, { n: "A", v: null, o: 150 }, { n: "c", v: 5, o: 100 }, { n: "a2", v: 2, o: -250 }];
  const g = { n: (r: typeof rows[0]) => r.n, v: (r: typeof rows[0]) => r.v, o: (r: typeof rows[0]) => oddsKey(r.o) };
  it("numbers high to low, blanks last, ties keep their order", () => {
    expect(sortRows(rows, g, { key: "v", dir: -1 }).map((r) => r.n)).toEqual(["c", "b", "a2", "A"]);
    expect(sortRows(rows, g, { key: "v", dir: 1 }).map((r) => r.n)).toEqual(["b", "a2", "c", "A"]);
  });
  it("text A to Z ignoring case", () => {
    expect(sortRows(rows, g, { key: "n", dir: 1 }).map((r) => r.n)).toEqual(["A", "a2", "b", "c"]);
  });
  it("American odds sort by payout", () => {
    expect(sortRows(rows, g, { key: "o", dir: -1 }).map((r) => r.o)).toEqual([150, 100, -110, -250]);
    expect(oddsKey(null)).toBeNull();
  });
  it("no column picked keeps the table's order", () => {
    expect(sortRows(rows, g, { key: null, dir: -1 })).toBe(rows);
    expect(cmp(undefined, 1, 1)).toBe(1);
  });
});

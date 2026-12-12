import { describe, expect, it } from "vitest";
import { archiveFileName, parseArchiveFileName, toUnabatedNba, unabatedPosition, fillDoubles } from "@/lib/archive/format";

describe("archive format", () => {
  it("names files like the Unabated uploads and reads them back", () => {
    const d = new Date(2026, 11, 11, 17, 1);
    expect(archiveFileName("NBA", d)).toBe("projections-nba (12-11-2026, 5-01 PM).csv");
    expect(archiveFileName("NBA", new Date(2026, 10, 27, 0, 5))).toBe("projections-nba (11-27-2026, 12-05 AM).csv");
    const p = parseArchiveFileName("projections-nba (11-27-2026, 6-41 PM).csv")!;
    expect(p.sport).toBe("NBA");
    expect(p.date.getTime()).toBe(new Date(2026, 10, 27, 18, 41).getTime());
  });
  it("maps positions", () => {
    expect(unabatedPosition("PG/SG")).toBe("G");
    expect(unabatedPosition("SG/SF")).toBe("G-F");
    expect(unabatedPosition("PF/C")).toBe("F-C");
    expect(unabatedPosition("G-F")).toBe("G-F");
  });
  it("matches the Unabated file's DFS points and keeps DD/TD", () => {
    const row = { playerId: null, name: "Derrick White", team: "BOS", pos: "PG/SG", sds: {}, values: { pts: 12.38, reb: 3.4, ast: 4.5, fg3m: 2.04, stl: 1, blk: 0.8, tov: 1.33, dd: 0.0152, td: 0.0001 } };
    const [u] = toUnabatedNba([row]);
    expect(u.fd_points).toBe("27.28");
    expect(u.dk_points).toBe("27.36");
    expect(u.double_double).toBe("0.0152");
    expect(u.position).toBe("G");
    expect(u.first_name).toBe("Derrick");
  });
  it("simulates double/triple-doubles when the file has none", () => {
    const { rows, simulated } = fillDoubles([{ playerId: null, name: "Big", team: "SAS", pos: "C", sds: {}, values: { pts: 29.4, reb: 12.92, ast: 2.7, blk: 2.98, stl: 1.19, tov: 2.72, fg3m: 2.22 } }]);
    expect(simulated).toBe(1);
    expect(rows[0].values.dd).toBeGreaterThan(0.5);
    expect(rows[0].values.td).toBeLessThan(0.05);
  });
});

import { describe, expect, it } from "vitest";
import { archiveFileName, parseArchiveFileName, toUnabatedNba, toUnabatedNfl, unabatedPosition, fillDoubles } from "@/lib/archive/format";
import { readFileSync, existsSync } from "node:fs";
import { autoMap, buildRows, parseCsvText } from "@/lib/projections";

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

  it("names NFL files in Eastern time like projections-nfl_unabated_2026-12-12_1210ET", () => {
    const p = parseArchiveFileName("projections-nfl_unabated_2026-12-12_1210ET.csv")!;
    expect(p.sport).toBe("NFL");
    expect(p.date.toISOString()).toBe("2026-12-12T17:10:00.000Z");
    expect(archiveFileName("NFL", p.date)).toBe("projections-nfl_unabated_2026-12-12_1210ET.csv");
    expect(archiveFileName("NFL", "2026-07-04T16:05:00Z")).toBe("projections-nfl_unabated_2026-07-04_1205ET.csv"); // summer time
  });
  const NFL = "/root/.claude/uploads/fd756fc9-f2cb-5f32-af2b-1aba151846d8/ac348998-projections-nfl_unabated_2026-12-12_1210ET.csv";
  it.skipIf(!existsSync(NFL))("round-trips an Unabated NFL file", () => {
    const p = parseCsvText(readFileSync(NFL, "utf8"));
    const rows = buildRows(p, autoMap(p.columns, "NFL"), "NFL", [], {}, {});
    const out = toUnabatedNfl(rows);
    const src = Object.fromEntries(p.rows.map((r) => [r.name, r]));
    for (const o of out) {
      const r = src[o.name];
      for (const k of ["id", "position", "team", "passing_yards", "receptions", "receiving_yards", "rushing_and_receiving_yards", "passing_and_rushing_yards", "anytime_touchdown_scorer"]) {
        const a = r[k] ?? "", b = o[k] ?? "";
        if (k === "id" || k === "position" || k === "team") { expect(b).toBe(a); continue; }
        if (a === "" || b === "") expect(a === "" ? b === "" || Number(b) === 0 : Number(a) === 0).toBe(true);
        else expect(Math.abs(Number(a) - Number(b))).toBeLessThan(0.051);
      }
    }
  });
});

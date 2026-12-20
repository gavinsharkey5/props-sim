import { describe, expect, it } from "vitest";
import { AUDIT_HEADER, band, parseCsv, runAudit, summarize } from "@/lib/audit";
import { auditPrompt } from "@/lib/auditPrompts";
import { DEFAULT_SIM_SETTINGS } from "@/lib/sim";

const csv = [
  AUDIT_HEADER,
  "NFL,Receiving Yards,Mike Evans,WR,SF,Yds,64.9,Rec,3.9,,,,49.5,-170,+170,DK,-150,+120,5,-5",
  "NFL,Receiving Yards,Mike Evans,WR,SF,Yds,64.9,Rec,3.9,,,,49.5,-170,+170,FD,-145,+115,5,-5", // same line at another book
  "NFL,Anytime Touchdown Scorer,Christian McCaffrey,RB,SF,Anytime TDS,1.15,,,,,,0.5,-206,,DK,-250,,1,",
  "NFL,Anytime Touchdown Scorer,Christian McCaffrey,RB,SF,Anytime TDS,1.15,,,,,,1.5,+215,,DK,+200,,1,",
  "NFL,Passing Yards,Brock Purdy,QB,SF,Yds,277.6,Comp,22.1,,,,249.5,-233,+233,Kalshi,-149,+123,19.2,-14.3",
  "NFL,Pass Attempts,Brock Purdy,QB,SF,Att,34,,,,,,33.5,-110,-110,DK,-110,-110,,",
  "NFL,Receptions,Nobody,WR,SF,,,,,,,,3.5,,,DK,-110,-110,,", // no fair odds: skipped
].join("\n");

describe("audit", () => {
  it("parses quoted CSV", () => {
    expect(parseCsv('a,"b,c","d ""e"""\n1,2,3')).toEqual([["a", "b,c", 'd "e"'], ["1", "2", "3"]]);
  });
  it("prices each unique line and matches Unabated closely", () => {
    const { lines, sport } = runAudit(csv, DEFAULT_SIM_SETTINGS);
    expect(sport).toBe("NFL");
    expect(lines).toHaveLength(5);
    const by = (m: string, l: number) => lines.find((x) => x.market === m && x.line === l)!;
    expect(Math.abs(by("Receiving Yards", 49.5).diff!)).toBeLessThan(1.5);
    expect(Math.abs(by("Anytime Touchdown Scorer", 0.5).diff!)).toBeLessThan(2); // RB curve splits McCaffrey vs Jacobs
    expect(Math.abs(by("Anytime Touchdown Scorer", 1.5).diff!)).toBeLessThan(1.5);
    expect(by("Anytime Touchdown Scorer", 1.5).marketKey).toBe("two_td");
    expect(Math.abs(by("Passing Yards", 249.5).diff!)).toBeLessThan(1.5);
    expect(by("Pass Attempts", 33.5).diff).toBeNull();
  });
  it("summarizes by market and bands", () => {
    const s = summarize(runAudit(csv, DEFAULT_SIM_SETTINGS).lines);
    expect(s.find((x) => x.market === "Pass Attempts")).toMatchObject({ n: 0, skipped: 1 });
    expect([band(0.5), band(1.5), band(3), band(null)]).toEqual(["ok", "warn", "bad", "none"]);
  });
  it("prices NBA markets including combos and double-doubles", () => {
    const nba = [
      AUDIT_HEADER,
      "NBA,Points,A,G,IND,Points,24.1,,,,,34,23.5,-115,+115,DK,-110,-110,,",
      "NBA,Points Rebounds Assists,A,G,IND,Points,24.1,Rebounds,5,Assists,6,34,34.5,-105,+105,DK,-110,-110,,",
      "NBA,Double Double,A,G,IND,Points,24.1,Rebounds,5,Assists,6,34,0.5,+300,,DK,+250,,,",
    ].join("\n");
    const { lines } = runAudit(nba, DEFAULT_SIM_SETTINGS);
    expect(lines.map((l) => l.marketKey)).toEqual(["pts", "pra", "dd"]);
    expect(lines.every((l) => l.ours != null)).toBe(true);
  });
  it("rejects files without fair odds", () => {
    expect(runAudit("a,b\n1,2", DEFAULT_SIM_SETTINGS).error).toBeTruthy();
  });
  it("prompts contain the exact header", () => {
    expect(auditPrompt("NFL")).toContain(AUDIT_HEADER);
    expect(auditPrompt("NBA")).toContain("Points Rebounds Assists");
    expect(auditPrompt("NBA")).not.toContain("Double Double");
  });
});

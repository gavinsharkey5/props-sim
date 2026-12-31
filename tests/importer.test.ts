import { describe, it, expect } from "vitest";
import { autoMap, buildRows, parseCsvText } from "../src/lib/projections";
import { toUnabatedNfl } from "../src/lib/archive/format";
import type { Player, Team } from "../src/lib/types";

// Synthetic rows in the same layouts as the user's three projection sources.

const NBA_DFS = `PLAYERID,PLAYER,SALARY,POS,TEAM,OPP,MINUTES,PTS,REB,AST,3PM,TO,STL,BLK,P-A,P-R,P-R-A,3PA,FTA,FTM,FGA,FGM,DD,TD
1,"Test Guard",9000,PG,PHI,MIL,33.0,22.5,4.0,5.0,2.4,1.8,1.4,0.6,27.5,26.5,31.5,6.5,5.6,5.0,16.3,7.7,0.05,0.001`;

const NFL_FANTASYPROS = `﻿"","","","","Projection","","Passing","","","","","Rushing","","","Receiving","","",""
"RANK","NAME","Position","Team","OPP","FPTS","ATT","CMP","YDS","TD","INT","ATT","YDS","TD","TGT","REC","YDS","TD"
"1","Test Back","RB","KC","ARZ","25.5","","0.0","0.0","0.00","0.0","21.9","96.9","1.07","4.9","4.2","37.1","0.26"
"2","Test Passer","QB","BUF","MIA","23.7","28.8","19.4","231.5","1.75","0.7","6.6","32.9","0.84","0.0","0.0","0.0","0.00"
"3","Empty Row","WR","CIN","WAS","25.1","","","","","","","","","","","",""`;

const CFB_UNABATED = `id,name,first_name,last_name,position,team,rushing_attempts,rushing_yards,longest_rush,passing_attempts,passing_completions,passing_yards,passing_touchdowns,longest_pass_completion,interceptions_thrown,rushing_and_receiving_yards,receptions,receiving_yards,longest_reception,tackles_and_assists,defensive_interceptions,sacks,extra_points_made,field_goals_made,total_kicking_points,passing_and_rushing_yards,anytime_touchdown_scorer
1,Test Qb,Test,Qb,QB,AF,26.1,143.9,,4.8,1.6,48.0,0.20,,,143.9,,,,,,,,,,191.9,1.80
2,Blank Guy,Blank,Guy,TE,AAM,,,,,,,,,,,,,,,,,,,,,`;

const CFB_WEEKLY = `\uFEFF"","","","","","Scoring","Projected Stats","","","","","","","","","","","","","",""
"RANK","NAME","POS","TEAM","OPP","FPTS","PATT","PCMP","PYDS","PTD","PINT","RUATT","RUYDS","RUTD","TGT","REC","RECYDS","RECTD","FMB","SACK","SACKYDS"
"1","Test Passer","QB","Texas Longhorns","Utah Utes","26.7","29.4","19.5","269.9","1.7","0.7","15","69.2","0.7","","","","","0.4","0.5","-2.5"
"2","Test Back","RB","Utah Utes","Texas Longhorns","20.1","","","","","","18","90.5","0.9","3","2.1","15.2","0.1","0.1","",""
"3","Test Wideout","WR","Texas Longhorns","Utah Utes","18","","","","","","","","","9","6.1","80.3","0.4","0","",""
"4","Same Name","WR","Oregon Ducks","Iowa Hawkeyes","9","","","","","","","","","4","3","40","0.3","0","",""
"5","Bench Guy","RB","Utah Utes","Texas Longhorns","0.0","","","","","","0","0","0","0","0","0","0","0","",""`;

describe("projection importer", () => {
  describe("college football weekly file (short headers, teams spelled out)", () => {
    const team = (abbr: string, name: string) => ({ id: `CFB-${abbr}`, sport: "CFB", abbr, name, color: "", record: "" }) as Team;
    const player = (id: string, name: string, t: string) => ({ id, sport: "CFB", name, teamId: `CFB-${t}`, pos: "WR" }) as Player;
    const teams = Object.fromEntries([team("TEX", "Texas Longhorns"), team("UTAH", "Utah Utes")].map((t) => [t.id, t]));
    const players = [player("p1", "Test Passer", "TEX"), player("p2", "Test Back", "UTAH"), player("p3", "Test Wideout", "TEX"), player("p4", "Same Name", "UTAH")];
    const p = parseCsvText(CFB_WEEKLY);
    const m = autoMap(p.columns, "CFB");
    const rows = buildRows(p, m, "CFB", players, teams, {});
    const by = Object.fromEntries(rows.map((r) => [r.name, r]));

    it("finds every stat, and doesn't read sacks a QB takes as sacks made", () => {
      expect(m).toEqual({ player: "NAME", team: "TEAM", opp: "OPP", pos: "POS", pass_yds: "PYDS", pass_td: "PTD", pass_att: "PATT", pass_cmp: "PCMP", pass_int: "PINT",
        rush_yds: "RUYDS", rush_att: "RUATT", rush_td: "RUTD", rec_yds: "RECYDS", rec: "REC", rec_td: "RECTD", ...(m.tgt ? { tgt: "TGT" } : {}) });
      expect(by["Test Passer"].values).toMatchObject({ pass_yds: 269.9, pass_td: 1.7, rush_yds: 69.2, rush_td: 0.7 });
      expect(by["Bench Guy"]).toBeUndefined();
    });

    it("makes Anytime TD from rushing plus receiving TDs, never passing, as in NFL", () => {
      const td = Object.fromEntries(toUnabatedNfl(rows).map((r) => [r.name, r.anytime_touchdown_scorer]));
      expect(td).toMatchObject({ "Test Passer": "0.70", "Test Back": "1.00", "Test Wideout": "0.40" });
    });

    it("saves team abbreviations and keeps a same-named player at another school apart", () => {
      expect(by["Test Back"]).toMatchObject({ playerId: "p2", team: "UTAH", opp: "TEX" });
      expect(by["Test Passer"].playerId).toBe("p1");
      expect(by["Same Name"].playerId).toBeNull();
    });

    it("matches an away player ESPN's roster is missing, whom the site lists under the home team", () => {
      const extra = [player("CFB-x-test-wideout", "Test Wideout", "UTAH"), player("CFB-x-same-name", "Same Name", "UTAH")];
      const got = Object.fromEntries(buildRows(p, m, "CFB", extra, teams, {}).map((r) => [r.name, r.playerId]));
      expect(got).toMatchObject({ "Test Wideout": "CFB-x-test-wideout", "Same Name": null });
    });

    describe("formal first names", () => {
      const file = (...names: string[]) => parseCsvText(CFB_WEEKLY.split("\n").slice(0, 2).concat(names.map((n) => `"1","${n}","WR","Texas Longhorns","Utah Utes","9","","","","","","","","","4","3","40","0.3","0","",""`)).join("\n"));
      const ids = (players: Player[], ...names: string[]) => buildRows(file(...names), m, "CFB", players, teams, {}).map((r) => r.playerId);
      const deuce = player("p5", "Deuce Alexander", "TEX");

      it("matches on team, last name and position", () => {
        expect(ids([deuce], "Hilton Alexander")).toEqual(["p5"]);
      });
      it("leaves it alone when the team or position differs", () => {
        expect(ids([player("p5", "Deuce Alexander", "UTAH")], "Hilton Alexander")).toEqual([null]);
        expect(ids([{ ...deuce, pos: "TE" }], "Hilton Alexander")).toEqual([null]);
      });
      it("leaves it alone when it could be two players, or two rows", () => {
        expect(ids([deuce, player("p6", "Bo Alexander", "TEX")], "Hilton Alexander")).toEqual([null]);
        expect(ids([deuce], "Hilton Alexander", "Quincy Alexander")).toEqual([null, null]);
      });
      it("never takes a player who has his own row", () => {
        expect(ids([deuce], "Hilton Alexander", "Deuce Alexander")).toEqual([null, "p5"]);
      });
    });

    it("remembers a match picked by hand", () => {
      expect(buildRows(p, m, "CFB", [player("p9", "T. Backman", "UTAH")], teams, { "test back|UTAH": "p9" }).find((r) => r.name === "Test Back")?.playerId).toBe("p9");
    });
  });

  it("reads NBA DFS-style exports without manual mapping", () => {
    const p = parseCsvText(NBA_DFS);
    const m = autoMap(p.columns, "NBA");
    expect(m).toMatchObject({ player: "PLAYER", team: "TEAM", pts: "PTS", reb: "REB", ast: "AST", fg3m: "3PM", tov: "TO", fg3a: "3PA", ftm: "FTM", fga: "FGA", minutes: "MINUTES" });
    const rows = buildRows(p, m, "NBA", [], {}, {});
    expect(rows[0].values).toMatchObject({ pts: 22.5, reb: 4, ast: 5, fg3m: 2.4, dd: 0.05, td: 0.001 });
    expect(rows[0].minutes).toBe(33);
  });

  it("reads FantasyPros two-row headers and ignores 0.0 / blank rows", () => {
    const p = parseCsvText(NFL_FANTASYPROS);
    expect(p.columns).toContain("Passing YDS");
    expect(p.columns).toContain("Receiving REC");
    const m = autoMap(p.columns, "NFL");
    expect(m).toMatchObject({ player: "NAME", pass_yds: "Passing YDS", rush_yds: "Rushing YDS", rec: "Receiving REC", rec_td: "Receiving TD" });
    const rows = buildRows(p, m, "NFL", [], {}, {});
    expect(rows.map((r) => r.name)).toEqual(["Test Back", "Test Passer"]);
    expect(rows[0].values.pass_yds).toBeUndefined(); // 0.0 = not projected
    expect(rows[0].values.rush_yds).toBe(96.9);
    expect(rows[1].values.pass_yds).toBe(231.5);
  });

  it("reads the Unabated CFB upload format, anytime TD as expected TDs", () => {
    const p = parseCsvText(CFB_UNABATED);
    const m = autoMap(p.columns, "CFB");
    expect(m).toMatchObject({ player: "name", pass_yds: "passing_yards", rush_att: "rushing_attempts", pass_int: "interceptions_thrown", anytime_td: "anytime_touchdown_scorer" });
    const rows = buildRows(p, m, "CFB", [], {}, {});
    expect(rows).toHaveLength(1);
    expect(rows[0].values).toMatchObject({ rush_yds: 143.9, pass_yds: 48, rush_td: 1.8 });
  });
});

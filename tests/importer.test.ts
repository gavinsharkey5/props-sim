import { describe, it, expect } from "vitest";
import { autoMap, buildRows, parseCsvText } from "../src/lib/projections";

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

describe("projection importer", () => {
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

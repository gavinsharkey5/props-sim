import type { MPlayer, MTeam, ModelData, ModelPos } from "./types";

/** Sheet name → rows (first row = headers), as SheetJS sheet_to_json(ws, { header: 1 }) gives them. */
export type Workbook = Record<string, unknown[][]>;

const TEAM_FIX: Record<string, string> = { LA: "LAR", JAC: "JAX", WSH: "WAS", OAK: "LV", SD: "LAC", STL: "LAR" };
export const teamKey = (t: unknown) => { const a = String(t ?? "").trim().toUpperCase(); return TEAM_FIX[a] ?? a; };

/** Player names compared loosely: case, punctuation and Jr./III suffixes ignored. */
export const nameKey = (n: string) =>
  n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[%,]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown) => (v == null ? "" : String(v).trim());

/** Rows of a sheet as objects keyed by header. Missing sheet → []. */
function table(wb: Workbook, sheet: string, headerRow = 0): Record<string, unknown>[] {
  const name = Object.keys(wb).find((k) => k.trim().toLowerCase() === sheet.toLowerCase());
  const rows = name ? wb[name] : undefined;
  if (!rows || rows.length <= headerRow) return [];
  const head = (rows[headerRow] ?? []).map((h) => str(h));
  return rows.slice(headerRow + 1).filter((r) => r && r.some((c) => c != null && c !== "")).map((r) => {
    const o: Record<string, unknown> = {};
    head.forEach((h, i) => { if (h && !(h in o)) o[h] = r[i]; });
    return o;
  });
}

export function parseModel(wb: Workbook, fileName: string, now = new Date()): ModelData {
  const teams: Record<string, MTeam> = {};
  const team = (t: unknown) => { const k = teamKey(t); return k ? (teams[k] ??= { abbr: k, olRank: null }) : null; };

  for (const r of table(wb, "ol_rank_2026")) { const t = team(r["Abbreviation"]); if (t) t.olRank = num(r["OL Rank"]); }
  for (const r of table(wb, "opc_rank")) {
    const t = team(r["Abbreviation"]);
    if (t) t.oc = { id: str(r["PC Name"]), name: str(r["PC Name"]), rank: num(r["Rank"]), paceRank: num(r["Pace Rank"]) };
  }
  for (const r of table(wb, "dpc_rank")) {
    const t = team(r["Abbreviation"]);
    if (t) t.dc = { id: str(r["PC Name"]), name: prettyId(str(r["PC Name"])), rank: num(r["Rank"]) };
  }
  for (const r of table(wb, "opc_passing_profiles_current")) {
    const t = team(r["team"]);
    if (!t) continue;
    const id = str(r["play_caller_id"]);
    t.oc = { ...(t.oc ?? { rank: null, paceRank: null }), id: id || t.oc?.id || "", name: str(r["play_caller"]) || prettyId(id) };
    t.pass = {
      seasons: num(r["pc_seasons"]), priorTeams: str(r["prior_teams"]).replace(/\|/g, ", "),
      topShare: num(r["top_target_share"]), topConsist: num(r["top_target_consistency_std"]), rank2: num(r["rank2_share"]),
      top3: num(r["top3_combined"]), wr1: num(r["wr1_share"]), te1: num(r["te1_share"]), teGroup: num(r["te_group_share"]),
      rbGroup: num(r["rb_group_share"]), hhi: num(r["hhi_concentration"]), example: str(r["max_share_example"]),
      tree: str(r["coaching_tree"]), status: str(r["data_status"]),
    };
  }
  for (const r of table(wb, "opc_rush_profile_current")) {
    const t = team(r["team"]);
    if (!t) continue;
    t.rush = {
      leadShare: num(r["lead_back_carry_share"]), leadConsist: num(r["lead_share_consistency_std"]), rank2: num(r["rank2_carry_share"]),
      inside5: num(r["lead_back_inside5_share"]), qbRun: num(r["qb_design_run_share"]), neutralRush: num(r["neutral_rush_rate"]),
      ypc: num(r["lead_back_ypc"]), example: str(r["max_share_example"]),
    };
  }
  // the OC's latest season calling plays, wherever it was
  const pace = table(wb, "oc_pace_and_effeciency");
  for (const t of Object.values(teams)) {
    if (!t.oc?.id) continue;
    const rows = pace.filter((r) => str(r["play_caller_id"]) === t.oc!.id).sort((a, b) => (num(b["season"]) ?? 0) - (num(a["season"]) ?? 0));
    const r = rows[0];
    if (!r) continue;
    t.pace = {
      season: num(r["season"]) ?? 0, team: teamKey(r["team"]), secPerSnap: num(r["neutral_sec_per_snap"]), paceRank: num(r["pace_rank_in_season"]),
      passRate: num(r["neutral_pass_rate"]), proe: num(r["proe"]), plays: num(r["plays_per_game"]), ppg: num(r["ppg"]),
      epa: num(r["off_epa_per_play"]), success: num(r["success_rate"]),
    };
  }
  for (const r of table(wb, "pos_ranks")) {
    const t = team(r["team"]);
    if (!t) continue;
    t.rooms = {
      overall: num(r["overall_rank"]), score: num(r["overall_skill_score"]), wr: num(r["WR_rank"]), rb: num(r["RB_rank"]), te: num(r["TE_rank"]),
      topWR: str(r["top_WRs"]), topRB: str(r["top_RBs"]), topTE: str(r["top_TEs"]),
    };
  }
  for (const r of table(wb, "2026_sos_by_team")) {
    const t = team(r["team"]);
    if (!t) continue;
    t.sos = { rank: num(r["sos_rank_hardest"]), full: num(r["sos_full"]), w15_17: num(r["sos_wk15_17"]), playoffRank: num(r["playoff_sos_rank_easiest"]), opps: str(r["wk15_16_17_opponents"]) };
  }

  const players: MPlayer[] = [];
  for (const pos of ["WR", "RB", "TE"] as ModelPos[]) {
    for (const r of table(wb, `${pos.toLowerCase()}_rank`)) {
      const name = str(r["Player"]);
      if (!name) continue;
      players.push({
        name, pos, team: teamKey(r["Team"]), posRank: num(r["Rank"]) ?? 0, talent: num(r["TalentScore"]), age: num(r["Age"]),
        madden: num(r["MaddenOVR"]), tgtShare: num(r["TgtShare"]), epa: num(r["EPA_per_Opp"]), prod: num(r["ProductionScore"]),
        eff: num(r["EfficiencyScore"]), gamesMissed: num(r["GamesMissed_24_25"]), rookie: /^(1|true|yes)$/i.test(str(r["Rookie2026"])),
      });
    }
  }
  return { version: 1, uploadedAt: now.toISOString(), fileName, players, teams };
}

/** "kyle_shanahan" → "Kyle Shanahan" */
export const prettyId = (id: string) => id.split(/[_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/** Basic shape check for data coming back from storage or a POST. */
export function isModel(x: unknown): x is ModelData {
  const m = x as ModelData;
  return !!m && m.version === 1 && Array.isArray(m.players) && !!m.teams && typeof m.teams === "object";
}

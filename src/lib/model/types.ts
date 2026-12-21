/** The NFL model built from the user's Mastersheet workbook (parsed in the browser, stored as JSON). */
export type ModelPos = "WR" | "RB" | "TE";

export interface MPlayer {
  name: string;
  pos: ModelPos;
  team: string; // team in the sheet (may be stale after trades; the site's team wins)
  posRank: number;
  talent: number | null; // 0-100
  age: number | null;
  madden: number | null;
  tgtShare: number | null; // 2024-25
  epa: number | null; // EPA per opportunity
  prod: number | null; // production score
  eff: number | null; // efficiency score
  gamesMissed: number | null;
  rookie: boolean;
}

export interface MCaller { id: string; name: string; rank: number | null }

export interface MPass {
  seasons: number | null;
  priorTeams: string;
  topShare: number | null; // avg share of the #1 target
  topConsist: number | null; // std across seasons (low = consistent)
  rank2: number | null;
  top3: number | null;
  wr1: number | null;
  te1: number | null;
  teGroup: number | null;
  rbGroup: number | null;
  hhi: number | null;
  example: string;
  tree: string;
  status: string; // HISTORY / NEW etc
}

export interface MRush {
  leadShare: number | null;
  leadConsist: number | null;
  rank2: number | null;
  inside5: number | null;
  qbRun: number | null;
  neutralRush: number | null;
  ypc: number | null;
  example: string;
}

export interface MPace {
  season: number;
  team: string; // team that season
  secPerSnap: number | null;
  paceRank: number | null;
  passRate: number | null;
  proe: number | null;
  plays: number | null;
  ppg: number | null;
  epa: number | null;
  success: number | null;
}

export interface MRooms {
  overall: number | null;
  score: number | null;
  wr: number | null;
  rb: number | null;
  te: number | null;
  topWR: string;
  topRB: string;
  topTE: string;
}

export interface MSos { rank: number | null; full: number | null; w15_17: number | null; playoffRank: number | null; opps: string }

export interface MTeam {
  abbr: string;
  olRank: number | null;
  oc?: MCaller & { paceRank: number | null };
  dc?: MCaller;
  pass?: MPass;
  rush?: MRush;
  pace?: MPace; // the OC's latest season as a play-caller (follows him across teams)
  rooms?: MRooms;
  sos?: MSos;
}

export interface ModelData {
  version: 1;
  uploadedAt: string;
  fileName: string;
  players: MPlayer[];
  teams: Record<string, MTeam>;
}

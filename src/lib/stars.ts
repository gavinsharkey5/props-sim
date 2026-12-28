import type { Sport } from "./types";

/**
 * NFL stars, as chosen by the user (Dec 13 2026; added to Dec 20 and Dec 27). Used for the ★ Stars list and the
 * "Stars only" parlay filter. Players can still be added on the cards with ☆.
 * Matched by name (case, punctuation and Jr./Sr./II suffixes ignored).
 */
export const NFL_STARS: Record<string, string[]> = {
  ARI: ["Trey McBride", "Jeremiyah Love"],
  ATL: ["Bijan Robinson", "Drake London"],
  BAL: ["Derrick Henry", "Zay Flowers"],
  BUF: ["Josh Allen", "James Cook", "DJ Moore"],
  CAR: ["Chuba Hubbard", "Tetairoa McMillan"],
  CHI: ["Caleb Williams"],
  CIN: ["Joe Burrow", "Ja'Marr Chase", "Tee Higgins", "Chase Brown"],
  CLE: ["Harold Fannin", "KC Concepcion"],
  DAL: ["Dak Prescott", "CeeDee Lamb", "George Pickens"],
  DEN: ["Jonah Coleman", "Pat Bryant"],
  DET: ["Jared Goff", "Jahmyr Gibbs", "Amon-Ra St. Brown", "Jameson Williams", "Sam LaPorta"],
  GB: ["Jordan Love", "Josh Jacobs", "Matthew Golden", "Christian Watson", "Tucker Kraft"],
  HOU: ["C.J. Stroud", "Nico Collins"],
  IND: ["Jonathan Taylor", "Tyler Warren"],
  JAX: ["Parker Washington"],
  KC: ["Patrick Mahomes", "Kenneth Walker", "Travis Kelce"],
  LAC: ["Justin Herbert", "Ladd McConkey"],
  LAR: ["Matthew Stafford", "Blake Corum", "Kyren Williams"],
  LV: ["Ashton Jeanty", "Brock Bowers", "Fernando Mendoza"],
  MIA: ["Caleb Douglas"],
  MIN: ["Justin Jefferson", "T.J. Hockenson", "Kirk Cousins"],
  NE: [],
  NO: ["Chris Olave", "Jordyn Tyson"],
  NYG: ["Malik Nabers", "Isaiah Likely"],
  NYJ: ["Breece Hall", "Garrett Wilson", "Omar Cooper Jr."],
  PHI: ["Saquon Barkley", "DeVonta Smith"],
  SEA: ["Jaxon Smith-Njigba"],
  SF: ["Brock Purdy", "Christian McCaffrey", "Mike Evans", "George Kittle"],
  TB: ["Bucky Irving", "Baker Mayfield"],
  TEN: ["Cam Ward", "Tony Pollard", "Carnell Tate"],
  WAS: ["Stefon Diggs", "Jayden Daniels"],
};

/** NBA stars, as chosen by the user (Dec 27 2026). Teams are only for reading; players match by name, so a trade changes nothing. */
export const NBA_STARS: Record<string, string[]> = {
  ATL: ["Jalen Johnson"],
  BKN: ["Julius Randle"],
  BOS: ["Jayson Tatum", "Paul George"],
  CLE: ["Donovan Mitchell"],
  DAL: ["Cooper Flagg", "Kyrie Irving"],
  DEN: ["Nikola Jokic", "Jamal Murray"],
  DET: ["Cade Cunningham"],
  GS: ["Stephen Curry"],
  HOU: ["Alperen Sengun", "Kevin Durant"],
  IND: ["Pascal Siakam", "Tyrese Haliburton"],
  LAL: ["Luka Doncic", "Austin Reaves"],
  MIA: ["Giannis Antetokounmpo", "Bam Adebayo"],
  MIL: ["Tyler Herro"],
  MIN: ["Anthony Edwards", "LaMelo Ball"],
  NO: ["Zion Williamson", "Michael Porter Jr."],
  NY: ["Karl-Anthony Towns", "Jalen Brunson"],
  OKC: ["Shai Gilgeous-Alexander"],
  ORL: ["Franz Wagner", "Paolo Banchero"],
  PHI: ["LeBron James", "Tyrese Maxey", "Joel Embiid", "Jaylen Brown"],
  PHX: ["Devin Booker"],
  POR: ["Deni Avdija", "Damian Lillard"],
  SA: ["Victor Wembanyama", "Stephon Castle", "Dylan Harper"],
  SAC: ["Darius Acuff Jr.", "Domantas Sabonis"],
  TOR: ["Scottie Barnes", "Kawhi Leonard"],
  UTAH: ["Keyonte George", "Lauri Markkanen"],
  WSH: ["Anthony Davis"],
};

/** Accents are dropped first, so "Nikola Jokić" and "Nikola Jokic" match. */
export const starKey = (name: string) =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");

const keys = (list: Record<string, string[]>) => new Set(Object.values(list).flat().map(starKey));
const STAR_KEYS: Partial<Record<Sport, Set<string>>> = { NFL: keys(NFL_STARS), NBA: keys(NBA_STARS) };

/** Sports with a hand-picked star list. The rest (CFB) use the top projections. */
export const hasStarList = (sport: Sport) => sport in STAR_KEYS;
export const isStar = (sport: Sport, name: string) => !!STAR_KEYS[sport]?.has(starKey(name));

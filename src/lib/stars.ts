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

export const starKey = (name: string) =>
  name.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");

const NFL_STAR_KEYS = new Set(Object.values(NFL_STARS).flat().map(starKey));
export const isNflStar = (name: string) => NFL_STAR_KEYS.has(starKey(name));

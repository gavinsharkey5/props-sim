import { TEAM_DATA } from "./mock/teams";
import type { Sport, Team } from "./types";

/** ESPN's logo file names, where they aren't just our abbreviation in lower case. */
const ESPN_CODE: Partial<Record<Sport, Record<string, string>>> = {
  NBA: { GSW: "gs", NOP: "no", NYK: "ny", SAS: "sa", UTA: "utah", WAS: "wsh" },
  NFL: { WAS: "wsh" },
};

/** An NBA or NFL team from its abbreviation, for places with no slate loaded. */
export function teamByAbbr(sport: string, abbr: string): Team | undefined {
  if (sport !== "NBA" && sport !== "NFL") return undefined;
  const t = TEAM_DATA[sport].find(([a]) => a === abbr);
  if (!t) return undefined;
  const code = ESPN_CODE[sport]?.[abbr] ?? abbr.toLowerCase();
  return { id: abbr, sport, abbr, name: t[1], color: t[2], record: "", logo: `https://a.espncdn.com/i/teamlogos/${sport.toLowerCase()}/500/${code}.png` };
}

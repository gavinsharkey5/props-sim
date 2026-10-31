import { SPORTS, type Sport } from "../types";
export function parseSport(s: string): Sport | null {
  const up = s.toUpperCase() as Sport;
  return SPORTS.includes(up) ? up : null;
}

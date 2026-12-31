/** A player's current injury status, from ESPN's league injury list. */
export interface Injury { status: string; injury?: string; back?: string; date: string }

/** ESPN status -> [short badge, colors]. Active has no badge. */
export const INJURY_STATUS: Record<string, [string, string]> = {
  Out: ["OUT", "bg-neg/20 text-down"], "Injured Reserve": ["IR", "bg-neg/20 text-down"], Suspension: ["SUSP", "bg-neg/20 text-down"],
  Doubtful: ["DOUBT", "bg-orange-500/20 text-orange-300"], Questionable: ["Q", "bg-warn/20 text-warn"], "Game-Time Decision": ["GTD", "bg-warn/20 text-warn"],
  Probable: ["PROB", "bg-pos/15 text-up"], "Day-To-Day": ["DAY", "bg-sky-500/15 text-sky-300"], Active: ["", ""],
};
export const injuryBadge = (status: string): [string, string] => INJURY_STATUS[status] ?? [status.slice(0, 4).toUpperCase(), "bg-line text-muted"];

/** "Questionable, ankle sprain" / "Out, knee, back around Jan 3" */
export const injuryText = (i: Injury) =>
  [i.status, i.injury, i.back && /Out|Reserve|Doubtful|Suspension/.test(i.status) ? `back around ${i.back}` : ""].filter(Boolean).join(", ");

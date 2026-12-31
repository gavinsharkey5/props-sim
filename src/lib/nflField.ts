/** Where each NFL position is drawn on the Lineups field: defense on top facing down, offense below facing up. */
import type { NflSpot, NflTeamLineup } from "./data/nflLineups";

/** x is a percent of the field's width, to the card's center. y is pixels from the top, to the card's top edge. */
interface At { x: number; y: number }
export interface Placed { spot: NflSpot; wide: At; phone: At }
export const WIDE_H = 644, PHONE_H = 764;
/** The line of scrimmage. */
export const WIDE_LOS = 362, PHONE_LOS = 404;

/** Spreads cards out evenly around the middle. */
const spread = (n: number, step: number) => Array.from({ length: n }, (_, i) => 50 + (i - (n - 1) / 2) * step);

/** Offense with two tight ends: the second one comes in, a receiver goes out, and the other two line up outside. */
export function twoTightEnds(t: NflTeamLineup): NflSpot[] {
  if (!t.te2) return t.offense;
  const moved = t.te2.missing.length > 0; // the hurt tight end shows under whoever takes his snaps
  const rest = t.offense.filter((s) => s.slot !== t.sits).map((s) => (s.slot === "wr3" ? { ...s, slot: t.sits! } : s.slot === "te" && moved ? { ...s, missing: [] } : s));
  return [...rest, t.te2];
}
/** Defense with four backs: the front seven player who sits in nickel replaces the fifth back. */
export const baseDefense = (t: NflTeamLineup): NflSpot[] => (t.base ? [...t.defense.filter((s) => s.slot !== "nb"), t.base] : t.defense);

export function fieldSpots(offense: NflSpot[], defense: NflSpot[]): Placed[] {
  const spots = new Map([...offense, ...defense].map((s) => [s.slot, s]));
  const wide: Record<string, At> = {}, phone: Record<string, At> = {};
  const row = (to: Record<string, At>, slots: string[], y: number, step: number) => {
    const here = slots.filter((s) => spots.has(s));
    spread(here.length, step).forEach((x, i) => { to[here[i]] = { x, y }; });
  };
  // the defense's right side is on the left of the screen. In a 3-4 the outside linebackers rush from the edge.
  const three = spots.has("lilb") || spots.has("rilb");
  const line = three ? ["wlb", "rde", "nt", "lde", "slb"] : ["rde", "rdt", "nt", "ldt", "lde"];
  const backers = three ? ["rilb", "lilb"] : ["wlb", "mlb", "slb"];

  row(wide, ["fs", "ss"], 8, 26);
  row(wide, backers, 126, 14);
  row(wide, line, 244, 11);
  Object.assign(wide, { nb: { x: 19, y: 156 }, rcb: { x: 6, y: 244 }, lcb: { x: 94, y: 244 } });
  row(wide, ["lt", "lg", "c", "rg", "rt"], 374, 10.5);
  Object.assign(wide, { wr1: { x: 6, y: 374 }, wr3: { x: 17, y: 408 }, te: { x: 82, y: 408 }, te2: { x: 18, y: 408 }, wr2: { x: 94, y: 374 }, qb: { x: 50, y: 496 }, rb: { x: 62, y: 516 } });

  // phones: up to six across. The free safety is deepest, the corners are out wide between the linebackers and the line,
  // and a 3-4's edge rushers stand a step off the line. Five on the line leave no room beside them, so the corners move up.
  const here = (slots: string[]) => slots.filter((s) => spots.has(s));
  const five = here(line).length > 4, corner = five ? 164 : 250;
  Object.assign(phone, { fs: { x: 30, y: 6 }, ss: { x: 76, y: 36 }, nb: { x: 25.5, y: 156 }, rcb: { x: 8.75, y: corner }, lcb: { x: 91.25, y: corner } });
  row(phone, backers, 146, 17.5);
  if (spots.has("nb") && here(backers).length > 1) here(backers).forEach((s, n) => { phone[s] = { x: 43 + n * 17.5, y: 146 }; });
  row(phone, line, 286, 16.5);
  if (three) for (const s of here(["wlb", "slb"])) phone[s].y = 272;
  // tight end beside the right tackle and a step back (level with the middle of the tackle's badge), quarterback behind the center,
  // running back behind him, receivers on the sides. The third receiver goes right of the quarterback, where there's room.
  const six = (n: number) => 50 + (n - 2.5) * 16.5;
  ["lt", "lg", "c", "rg", "rt", "te"].forEach((s, n) => { phone[s] = { x: six(n), y: s === "te" ? 426 : 416 }; });
  Object.assign(phone, { wr1: { x: six(0), y: 538 }, qb: { x: six(2), y: 538 }, wr3: { x: six(3.5), y: 562 }, wr2: { x: six(5), y: 538 }, rb: { x: six(2), y: 654 } });

  phone.te2 = phone.wr3; // the third receiver is off the field

  return [...spots.values()].flatMap((spot) => (wide[spot.slot] && phone[spot.slot] ? [{ spot, wide: wide[spot.slot], phone: phone[spot.slot] }] : []));
}

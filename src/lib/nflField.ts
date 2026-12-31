/** Where each NFL position is drawn on the Lineups field: defense on top facing down, offense below facing up. */
import type { NflSpot } from "./data/nflLineups";

/** x is a percent of the field's width, to the card's center. y is pixels from the top, to the card's top edge. */
interface At { x: number; y: number }
export interface Placed { spot: NflSpot; wide: At; phone: At }
export const WIDE_H = 644, PHONE_H = 716;
/** The line of scrimmage. */
export const WIDE_LOS = 362, PHONE_LOS = 356;

/** Spreads cards out evenly around the middle. */
const spread = (n: number, step: number) => Array.from({ length: n }, (_, i) => 50 + (i - (n - 1) / 2) * step);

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
  Object.assign(wide, { wr1: { x: 6, y: 374 }, wr3: { x: 17, y: 408 }, te: { x: 82, y: 408 }, wr2: { x: 94, y: 374 }, qb: { x: 50, y: 496 }, rb: { x: 62, y: 516 } });

  // phones: never more than five across
  row(phone, ["fs", "ss"], 6, 40);
  row(phone, ["rcb", "nb", ...backers, "lcb"], 122, 20);
  row(phone, line, 238, 20);
  row(phone, ["lt", "lg", "c", "rg", "rt"], 368, 20);
  // quarterback behind the center, running back behind him, receivers on the sides
  Object.assign(phone, { wr1: { x: 10, y: 484 }, wr3: { x: 30, y: 508 }, qb: { x: 50, y: 484 }, te: { x: 70, y: 508 }, wr2: { x: 90, y: 484 }, rb: { x: 50, y: 600 } });

  return [...spots.values()].flatMap((spot) => (wide[spot.slot] && phone[spot.slot] ? [{ spot, wide: wide[spot.slot], phone: phone[spot.slot] }] : []));
}

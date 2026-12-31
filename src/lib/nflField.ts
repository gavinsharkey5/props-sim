/** Where each NFL position is drawn on the Lineups field: defense on top facing down, offense below facing up. */
import type { NflSpot } from "./data/nflLineups";

/** x is a percent of the field's width, to the card's center. y is pixels from the top, to the card's top edge. */
interface At { x: number; y: number }
export interface Placed { spot: NflSpot; wide: At; phone: At }
export const WIDE_H = 640, PHONE_H = 648;
/** The line of scrimmage. */
export const WIDE_LOS = 350, PHONE_LOS = 321;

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

  row(wide, ["fs", "ss"], 10, 26);
  row(wide, backers, 122, 14);
  row(wide, line, 234, 11);
  Object.assign(wide, { nb: { x: 19, y: 150 }, rcb: { x: 6, y: 234 }, lcb: { x: 94, y: 234 } });
  row(wide, ["lt", "lg", "c", "rg", "rt"], 366, 10.5);
  Object.assign(wide, { wr1: { x: 6, y: 366 }, wr3: { x: 17, y: 400 }, te: { x: 82, y: 400 }, wr2: { x: 94, y: 366 }, qb: { x: 50, y: 496 }, rb: { x: 62, y: 516 } });

  // phones: never more than five across
  row(phone, ["fs", "ss"], 6, 40);
  row(phone, ["rcb", "nb", ...backers, "lcb"], 110, 20);
  row(phone, line, 214, 20);
  row(phone, ["lt", "lg", "c", "rg", "rt"], 331, 20);
  row(phone, ["wr1", "wr3", "te", "wr2"], 435, 24);
  row(phone, ["qb", "rb"], 539, 30);

  return [...spots.values()].flatMap((spot) => (wide[spot.slot] && phone[spot.slot] ? [{ spot, wide: wide[spot.slot], phone: phone[spot.slot] }] : []));
}

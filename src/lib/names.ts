import { normName } from "./projections";

const split = (name: string) => {
  const [first = "", ...last] = normName(name).split(" ");
  return { first, last: last.join(" ") };
};

/**
 * "Kenneth Walker III" -> "K. Walker III". When someone in `others` would look the same, it uses as many letters of the
 * first name as it takes to tell them apart: "Bi. Robinson" and "Br. Robinson".
 */
export function shortName(name: string, others: string[] = []): string {
  const m = name.trim().match(/^(\S+)\s+(.+)$/);
  if (!m) return name;
  const me = split(name);
  const twins = others.map(split).filter((o) => o.last === me.last && o.first !== me.first && o.first[0] === me.first[0]);
  if (!twins.length) return `${m[1][0]}. ${m[2]}`;
  const letters = m[1].replace(/[^\p{L}]/gu, "");
  let n = 2;
  while (n < letters.length && twins.some((o) => o.first.slice(0, n) === me.first.slice(0, n))) n++;
  return n >= letters.length ? name : `${letters.slice(0, n)}. ${m[2]}`;
}

/**
 * One link that opens a sportsbook with every leg of a parlay already in its bet slip, made from the single-bet
 * links the odds feed sends. Each book joins legs its own way. Books whose slip can't be filled this way return null.
 */
type Join = (urls: URL[], raw: string[]) => string | null;

const params = (urls: URL[], k: string) => { const v = urls.map((u) => u.searchParams.get(k)); return v.every((x): x is string => !!x) ? v : null; };
/** A query value exactly as the book sent it: DraftKings ids contain escapes that must not be decoded. */
const rawParam = (link: string, k: string) => new RegExp(`[?&]${k}=([^&#]+)`).exec(link)?.[1];

const JOIN: Record<string, Join> = {
  draftkings: (_, raw) => { const ids = raw.map((r) => rawParam(r, "outcomes")); return ids.every(Boolean) ? `https://sportsbook.draftkings.com/?outcomes=${ids.join("+")}` : null; },
  fanduel: (urls) => {
    const m = params(urls, "marketId"), s = params(urls, "selectionId");
    return m && s ? `https://sportsbook.fanduel.com/addToBetslip?${m.map((id, i) => `marketId[${i}]=${id}&selectionId[${i}]=${s[i]}`).join("&")}` : null;
  },
  caesars: (urls) => { const ids = params(urls, "selectionIds"); return ids ? `https://sportsbook.caesars.com/?selectionIds=${ids.join(",")}&dl=betslip` : null; },
  thescore: (urls) => {
    const p = ["market_selection_id", "odds_numerator", "odds_denominator"].map((k) => [k, params(urls, `${k}[0]`)] as const);
    return p.every(([, v]) => v) ? `https://sportsbook.thescore.bet/?${urls.map((_, i) => p.map(([k, v]) => `${k}[${i}]=${v![i]}`).join("&")).join("&")}` : null;
  },
  betmgm: (urls, raw) => { const ids = params(urls, "options"); return ids ? `${raw[0].split("?")[0]}?options=${ids.join(",")}&type=Combo` : null; },
  fanatics: (urls) => {
    const legs = urls.map((u) => { try { return (JSON.parse(u.searchParams.get("deep_link_sub1") ?? "") as { legs?: unknown[] }).legs ?? []; } catch { return []; } });
    if (legs.some((l) => !l.length)) return null;
    const out = new URL(urls[0]);
    out.searchParams.set("deep_link_sub1", JSON.stringify({ legs: legs.flat() }));
    return out.toString();
  },
};

/** The parlay's link at a book (it may still hold {state}), or null when the book can't be filled from a link. */
export function parlayLink(book: string, links: (string | undefined)[]): string | null {
  const join = JOIN[book];
  if (!join || links.length < 2 || !links.every((l): l is string => !!l)) return null;
  try { return join(links.map((l) => new URL(l.replaceAll("{state}", "xx"))), links); } catch { return null; }
}

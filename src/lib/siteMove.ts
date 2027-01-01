/**
 * Moving from betpropsright.com to buildmybetslip.com. Browsers keep saved settings, picks and placed marks per
 * address, so old links stop at /move on the old address first, which hands them to /move on the new one.
 */
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";

export const NEW_SITE = "https://www.buildmybetslip.com";
const OLD_HOST = /^(www\.)?betpropsright\.com$/;
const MAIN = "propsim-v1"; // the store with settings; once it exists here, the move is done
const SKIP = ["propsim-edges", "propsim-owner", "propsim-paper-ping"]; // asked from the server again
const MAX_HASH = 1_500_000; // browsers cut off addresses near 2 MB

export const isOldHost = (host: string) => OLD_HOST.test(host);

/** Only ever a page on this site. */
export const safePath = (to: string | null) => (to && /^\/(?![/\\])/.test(to) && !to.startsWith("/move") ? to : "/");

/** "/move?to=/player/5&x=1" → "/player/5?x=1" (the redirect adds the page's own options after `to`) */
export function destination(search: string): string {
  const q = new URLSearchParams(search), to = safePath(q.get("to"));
  q.delete("to");
  return to + (q.size ? `?${q}` : "");
}

type Store = Pick<Storage, "length" | "key" | "getItem" | "setItem">;

const encode = (o: Record<string, string>) => {
  const bytes = gzipSync(strToU8(JSON.stringify(o)));
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Everything saved here, packed for the address bar. Uploaded projections are left out when too big: the account has them. */
export function pack(store: Store): string {
  const o: Record<string, string> = {};
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith("propsim-") && !SKIP.includes(k)) o[k] = store.getItem(k) ?? "";
  }
  if (!Object.keys(o).length) return "";
  let out = encode(o);
  if (out.length > MAX_HASH && o[MAIN]) {
    try {
      const main = JSON.parse(o[MAIN]);
      main.state = { ...main.state, projectionSets: [] };
      o[MAIN] = JSON.stringify(main);
      out = encode(o);
    } catch { /* not readable: too big to move */ }
  }
  return out.length > MAX_HASH ? "" : out;
}

/** Saves what the old address sent, only in a browser that has nothing here yet. */
export function unpack(hash: string, referrer: string, store: Store): boolean {
  try {
    if (!hash || !isOldHost(new URL(referrer).hostname) || store.getItem(MAIN)) return false;
    const bytes = Uint8Array.from(atob(hash.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const o = JSON.parse(strFromU8(gunzipSync(bytes))) as Record<string, unknown>;
    const entries = Object.entries(o).filter((e): e is [string, string] => e[0].startsWith("propsim-") && !SKIP.includes(e[0]) && typeof e[1] === "string");
    for (const [k, v] of entries) store.setItem(k, v);
    return entries.length > 0;
  } catch { return false; } // a broken or blocked hand-off must never stop the visit
}

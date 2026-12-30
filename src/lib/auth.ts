/**
 * Basic login: an allowlist of email:password pairs in the AUTH_USERS environment variable
 * (e.g. "me@example.com:pass1,friend@example.com:pass2"), and a signed session cookie.
 * Uses Web Crypto only, so it runs in middleware (edge) and route handlers.
 */
export const SESSION_COOKIE = "ps_session";
export const SESSION_DAYS = 30;

export interface AuthUser { email: string; password: string }

export function parseUsers(raw: string | undefined): AuthUser[] {
  if (!raw) return [];
  return raw.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).flatMap((pair) => {
    const i = pair.indexOf(":");
    if (i <= 0) return [];
    return [{ email: pair.slice(0, i).trim().toLowerCase(), password: pair.slice(i + 1) }];
  });
}

/** login is required when users are configured, and always on Vercel deployments (fails closed) */
export function authRequired(): boolean {
  return parseUsers(process.env.AUTH_USERS).length > 0 || !!process.env.VERCEL_ENV;
}

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function key(): Promise<CryptoKey> {
  // AUTH_SECRET if set; otherwise derived from the user list, so changing a password signs everyone out
  const material = process.env.AUTH_SECRET || `propsim-session|${process.env.AUTH_USERS ?? ""}`;
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(material));
  return crypto.subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function sign(payload: string): Promise<string> {
  return b64url(await crypto.subtle.sign("HMAC", await key(), enc.encode(payload)));
}

/** constant-time string compare */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function makeSession(email: string, now = Date.now()): Promise<string> {
  const payload = `${encodeURIComponent(email)}|${now + SESSION_DAYS * 864e5}`;
  return `${payload}|${await sign(payload)}`;
}

/** returns the signed-in email, or null */
export async function readSession(token: string | undefined, now = Date.now()): Promise<string | null> {
  if (!token) return null;
  const parts = token.split("|");
  if (parts.length !== 3) return null;
  const [em, exp, sig] = parts;
  if (!(+exp > now)) return null;
  if (!safeEqual(sig, await sign(`${em}|${exp}`))) return null;
  const email = decodeURIComponent(em);
  // still on the list?
  const users = parseUsers(process.env.AUTH_USERS);
  if (users.length && !users.some((u) => u.email === email)) return null;
  return email;
}

/**
 * Who sees edges made from the default (last-10) averages: the emails in EDGE_USERS, separated by commas.
 * Everyone else sees recent results until they upload projections. Not set: nobody. No login (local): shown.
 */
export function seesDefaultEdges(email: string | null): boolean {
  return onList(process.env.EDGE_USERS, email);
}

/** Who sees the Odds API credits and can re-pull odds (which spends them): the emails in REFRESH_USERS. Not set: nobody. No login (local): everyone. */
export function canRefresh(email: string | null): boolean {
  return onList(process.env.REFRESH_USERS, email);
}

/** Who sees the owner's own extras, such as "Hide o/u": the emails in OWNER_USERS. Not set: nobody. No login (local): shown. */
export function isOwner(email: string | null): boolean {
  return onList(process.env.OWNER_USERS, email);
}

/** Is this email in a comma-separated list? Always yes when the site has no login. */
function onList(list: string | undefined, email: string | null): boolean {
  if (!authRequired()) return true;
  return !!email && (list ?? "").toLowerCase().split(/[,\n]/).map((x) => x.trim()).filter(Boolean).includes(email.toLowerCase());
}

export function checkPassword(email: string, password: string): boolean {
  const e = email.trim().toLowerCase();
  let ok = false;
  for (const u of parseUsers(process.env.AUTH_USERS)) if (u.email === e && safeEqual(u.password, password)) ok = true;
  return ok;
}

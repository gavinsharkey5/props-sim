import { getAccount, missingSettings, supabaseOn, type Account } from "@/lib/supabaseAuth";

/**
 * Login, and a signed session cookie. Who can sign in comes from Supabase when SUPABASE_URL is set; otherwise
 * from an allowlist of email:password pairs in AUTH_USERS (e.g. "me@example.com:pass1,friend@example.com:pass2").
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
  return supabaseOn() || parseUsers(process.env.AUTH_USERS).length > 0 || !!process.env.VERCEL_ENV;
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

/** How long a Supabase session runs before asking Supabase if the login still exists. */
export const RECHECK_MS = 30 * 60e3;
const RETRY_MS = 60e3;
let retryAt = 0; // Supabase didn't answer: leave it alone until then

interface SupaSession { email: string; exp: number; id: string; issued: number; checked: number }

async function packSupa(s: SupaSession): Promise<string> {
  const payload = ["sb", encodeURIComponent(s.email), s.exp, encodeURIComponent(s.id), s.issued, s.checked].join("|");
  return `${payload}|${await sign(payload)}`;
}

export const makeSupaSession = (a: Pick<Account, "id" | "email">, now = Date.now()) =>
  packSupa({ email: a.email, id: a.id, exp: now + SESSION_DAYS * 864e5, issued: now, checked: now });

async function readSupa(token: string | undefined, now: number): Promise<SupaSession | null> {
  if (!token || missingSettings().length) return null;
  const parts = token.split("|");
  if (parts.length !== 7 || parts[0] !== "sb") return null;
  if (!safeEqual(parts[6], await sign(parts.slice(0, 6).join("|")))) return null;
  const [, em, exp, id, issued, checked] = parts;
  return +exp > now ? { email: decodeURIComponent(em), exp: +exp, id: decodeURIComponent(id), issued: +issued, checked: +checked } : null;
}

/**
 * For middleware: who is signed in, asking Supabase again every RECHECK_MS so removed people lose access.
 * `renew` is a fresh cookie to send. If Supabase is down, people already signed in stay signed in.
 */
export async function checkSession(token: string | undefined, now = Date.now()): Promise<{ email: string | null; renew?: string }> {
  if (!supabaseOn()) return { email: await readSession(token, now) };
  const s = await readSupa(token, now);
  if (!s) return { email: null };
  if (now - s.checked < RECHECK_MS || now < retryAt) return { email: s.email };
  const r = await getAccount(s.id);
  if (!r.ok) {
    console.error("couldn't recheck a login with Supabase", r.status, r.code);
    retryAt = now + RETRY_MS;
    return { email: s.email };
  }
  const a = r.value;
  if (!a || a.banned || s.issued < a.validFrom) return { email: null };
  return { email: a.email, renew: await packSupa({ ...s, email: a.email, checked: now }) };
}

export const sessionCookie = {
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: SESSION_DAYS * 86400,
};

/** returns the signed-in email, or null */
export async function readSession(token: string | undefined, now = Date.now()): Promise<string | null> {
  if (supabaseOn()) return (await readSupa(token, now))?.email ?? null;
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

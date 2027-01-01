/**
 * Supabase keeps the emails and passwords; the site keeps its own signed cookie (src/lib/auth.ts).
 * Server only: SUPABASE_SECRET_KEY must never reach the browser. Plain fetch, so it also runs in middleware.
 */
export interface Account { id: string; email: string; banned: boolean; /** sessions started before this are over (password changed) */ validFrom: number }
export type Fail = { ok: false; status: number; code: string };
export type Result<T> = { ok: true; value: T } | Fail;
type Json = Record<string, unknown>;

const MIN_SECRET = 32;
const TIMEOUT_MS = 5000;

/** Setting SUPABASE_URL switches the login from the AUTH_USERS list to Supabase. */
export const supabaseOn = () => !!process.env.SUPABASE_URL;

/** The settings Supabase login still needs. Nobody gets in until this is empty. */
export function missingSettings(): string[] {
  const out: string[] = [];
  if (!process.env.SUPABASE_SECRET_KEY) out.push("SUPABASE_SECRET_KEY");
  if ((process.env.AUTH_SECRET ?? "").length < MIN_SECRET) out.push(`AUTH_SECRET (${MIN_SECRET}+ characters)`);
  return out;
}

async function call(method: string, path: string, opts: { body?: Json; token?: string; ip?: string | null } = {}): Promise<Result<Json>> {
  const headers: Record<string, string> = { apikey: process.env.SUPABASE_SECRET_KEY ?? "", "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.ip) headers["Sb-Forwarded-For"] = opts.ip; // limits guessing per visitor, not for the whole site at once
  try {
    const r = await fetch(`${process.env.SUPABASE_URL!.replace(/\/+$/, "")}/auth/v1${path}`, {
      method, headers, body: opts.body && JSON.stringify(opts.body), cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const j = (await r.json().catch(() => ({}))) as Json;
    return r.ok ? { ok: true, value: j } : { ok: false, status: r.status, code: String(j.error_code ?? j.code ?? j.error ?? "") };
  } catch {
    return { ok: false, status: 0, code: "unreachable" };
  }
}

function toAccount(u: unknown): Account | null {
  const x = (u ?? {}) as { id?: unknown; email?: unknown; banned_until?: string | null; app_metadata?: { sessions_valid_from?: unknown } };
  if (typeof x.id !== "string" || typeof x.email !== "string" || !x.email) return null;
  return {
    id: x.id, email: x.email.toLowerCase(), banned: !!x.banned_until && Date.parse(x.banned_until) > Date.now(),
    validFrom: Number(x.app_metadata?.sessions_valid_from) || 0,
  };
}

function signedIn(r: Result<Json>): Result<{ account: Account; token: string }> {
  if (!r.ok) return r;
  const account = toAccount(r.value.user);
  const token = r.value.access_token;
  return account && typeof token === "string" ? { ok: true, value: { account, token } } : { ok: false, status: 502, code: "bad_answer" };
}

export const signIn = async (email: string, password: string, ip?: string | null) =>
  signedIn(await call("POST", "/token?grant_type=password", { body: { email, password }, ip }));

/** Trade the one-time code from an invite or reset email for that account. Works once. */
export const openEmailLink = async (type: "invite" | "recovery", tokenHash: string, ip?: string | null) =>
  signedIn(await call("POST", "/verify", { body: { type, token_hash: tokenHash }, ip }));

/** Sends the reset email when the address has a login; Supabase doesn't say whether it does. */
export const sendReset = (email: string, ip?: string | null) => call("POST", "/recover", { body: { email }, ip });

/** Saves the new password, then ends every session started before `now`. */
export async function setPassword(token: string, password: string, now = Date.now(), ip?: string | null): Promise<Result<Account>> {
  const r = await call("PUT", "/user", { token, body: { password }, ip });
  if (!r.ok) return r;
  const account = toAccount(r.value);
  if (!account) return { ok: false, status: 502, code: "bad_answer" };
  const m = await call("PUT", `/admin/users/${account.id}`, { body: { app_metadata: { sessions_valid_from: now } } });
  if (!m.ok) console.error("password changed, but older sessions were not ended", m.status, m.code);
  return { ok: true, value: account };
}

/** The account as it is now; null when it was deleted. A failure means Supabase couldn't say. */
export async function getAccount(id: string): Promise<Result<Account | null>> {
  const r = await call("GET", `/admin/users/${encodeURIComponent(id)}`);
  if (!r.ok) return r.status === 404 && r.code === "user_not_found" ? { ok: true, value: null } : r;
  const a = toAccount(r.value);
  return a ? { ok: true, value: a } : { ok: false, status: 502, code: "bad_answer" };
}

/** The visitor's address; Vercel sets this header itself, so it can't be faked there. */
export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || null;

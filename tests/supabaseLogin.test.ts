import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** A stand-in for Supabase's auth API with one account. */
type U = { id: string; email: string; password: string; banned_until?: string; app_metadata: Record<string, unknown> };
let users: U[], links: Record<string, string>, tokens: Record<string, string>, down: boolean, calls: { path: string; headers: Record<string, string> }[];
const J = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function fake(url: string, init: RequestInit) {
  if (down) throw new Error("down");
  const path = url.replace("https://p.supabase.co/auth/v1", ""), headers = init.headers as Record<string, string>;
  calls.push({ path, headers });
  const b = init.body ? JSON.parse(String(init.body)) : {};
  const session = (u: U) => { const t = `tok${Object.keys(tokens).length}`; tokens[t] = u.id; return J({ access_token: t, user: u }); };
  if (path.startsWith("/token")) { const u = users.find((x) => x.email === b.email && x.password === b.password); return u ? session(u) : J({ error_code: "invalid_credentials" }, 400); }
  if (path === "/verify") { const u = users.find((x) => x.id === links[b.token_hash]); delete links[b.token_hash]; return u ? session(u) : J({ error_code: "otp_expired" }, 403); }
  if (path === "/recover") return J({});
  if (path === "/user") {
    const u = users.find((x) => x.id === tokens[headers.Authorization.slice(7)])!;
    if (b.password === "password12") return J({ error_code: "weak_password" }, 422);
    u.password = b.password; return J(u);
  }
  const u = users.find((x) => path === `/admin/users/${x.id}`);
  if (!u) return J({ error_code: "user_not_found" }, 404);
  if (init.method === "PUT") Object.assign(u.app_metadata, b.app_metadata);
  return J(u);
}

const load = async () => {
  vi.resetModules();
  const [auth, login, password, forgot, mw] = await Promise.all([import("@/lib/auth"), import("@/app/api/auth/login/route"), import("@/app/api/auth/password/route"), import("@/app/api/auth/forgot/route"), import("@/middleware")]);
  return { ...auth, login: login.POST, password: password.POST, forgot: forgot.POST, mw: mw.middleware };
};
const req = (path: string, body?: unknown, cookie?: string) => new NextRequest(`https://site.test${path}`, {
  method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, headers: { "x-forwarded-for": "9.9.9.9, 1.1.1.1", ...(cookie ? { cookie } : {}) },
});
const cookieOf = (r: Response, name = "ps_session") => r.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0];
const value = (r: Response) => decodeURIComponent(cookieOf(r)!.slice("ps_session=".length));
const LINK = "a".repeat(40);

beforeEach(() => {
  users = [{ id: "u1", email: "me@x.com", password: "first-password", app_metadata: {} }];
  links = {}; tokens = {}; down = false; calls = [];
  vi.stubGlobal("fetch", vi.fn(fake));
  vi.stubEnv("SUPABASE_URL", "https://p.supabase.co/"); vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_x"); vi.stubEnv("AUTH_SECRET", "s".repeat(32));
  vi.stubEnv("AUTH_USERS", "old@x.com:old");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Supabase login", () => {
  it("signs in with the right password only, and passes on the visitor's address", async () => {
    const a = await load();
    const ok = await a.login(req("/api/auth/login", { email: " ME@x.com", password: "first-password" }));
    expect(ok.status).toBe(200);
    expect(await a.readSession(value(ok))).toBe("me@x.com");
    expect(calls[0].headers).toMatchObject({ apikey: "sb_secret_x", "Sb-Forwarded-For": "9.9.9.9" });
    expect((await a.login(req("/api/auth/login", { email: "me@x.com", password: "nope" }))).status).toBe(401);
    expect((await a.login(req("/api/auth/login", { email: "old@x.com", password: "old" }))).status).toBe(401); // the old list is off
  });

  it("lets nobody in while a setting is missing", async () => {
    const a = await load();
    const tok = await a.makeSupaSession({ id: "u1", email: "me@x.com" });
    vi.stubEnv("AUTH_SECRET", "short");
    expect(await a.readSession(tok)).toBe(null);
    expect(await a.readSession(await a.makeSupaSession({ id: "u1", email: "me@x.com" }))).toBe(null);
    expect((await a.login(req("/api/auth/login", { email: "me@x.com", password: "first-password" }))).status).toBe(503);
  });

  it("rejects changed, expired and old-style cookies", async () => {
    const a = await load();
    const tok = await a.makeSupaSession({ id: "u1", email: "me@x.com" });
    expect(await a.readSession(tok.replace("me%40", "you%40"))).toBe(null);
    expect(await a.readSession(await a.makeSupaSession({ id: "u1", email: "me@x.com" }, Date.now() - 31 * 864e5))).toBe(null);
    expect(await a.readSession(await a.makeSession("me@x.com"))).toBe(null);
  });

  it("rechecks after 30 minutes: renews, or signs out removed and banned people", async () => {
    const a = await load();
    const t0 = Date.now(), later = t0 + a.RECHECK_MS + 1;
    const tok = await a.makeSupaSession({ id: "u1", email: "me@x.com" }, t0);
    expect(await a.checkSession(tok, t0 + 1000)).toEqual({ email: "me@x.com" });
    expect(calls.length).toBe(0);
    const r = await a.checkSession(tok, later);
    expect(r.email).toBe("me@x.com");
    await a.checkSession(r.renew, later + 1000);
    expect(calls.length).toBe(1); // the renewed cookie doesn't ask again
    users[0].banned_until = new Date(Date.now() + 864e5).toISOString();
    expect((await a.checkSession(tok, later)).email).toBe(null);
    users = [];
    expect((await a.checkSession(tok, later)).email).toBe(null);
  });

  it("keeps people signed in while Supabase is down, without asking on every request", async () => {
    const a = await load();
    const tok = await a.makeSupaSession({ id: "u1", email: "me@x.com" }, Date.now() - a.RECHECK_MS - 1);
    down = true;
    expect(await a.checkSession(tok)).toEqual({ email: "me@x.com" });
    await a.checkSession(tok);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await a.login(req("/api/auth/login", { email: "me@x.com", password: "first-password" }))).status).toBe(503);
  });

  it("sets a password from an email link once, signs in, and ends older sessions", async () => {
    const a = await load();
    links[LINK] = "u1";
    const old = await a.makeSupaSession({ id: "u1", email: "me@x.com" }, Date.now() - a.RECHECK_MS - 1);
    const r = await a.password(req("/api/auth/password", { type: "recovery", token: LINK, password: "second-password" }));
    expect(r.status).toBe(200);
    expect((await a.checkSession(value(r), Date.now() + a.RECHECK_MS + 1)).email).toBe("me@x.com");
    expect((await a.checkSession(old)).email).toBe(null);
    expect((await a.password(req("/api/auth/password", { type: "recovery", token: LINK, password: "third-password" }))).status).toBe(410);
    expect(users[0].password).toBe("second-password");
  });

  it("lets you try again on the same link after a weak password", async () => {
    const a = await load();
    links[LINK] = "u1";
    expect((await a.password(req("/api/auth/password", { type: "invite", token: LINK, password: "short" }))).status).toBe(400);
    expect(calls.length).toBe(0); // too short never spends the link
    const weak = await a.password(req("/api/auth/password", { type: "invite", token: LINK, password: "password12" }));
    expect(weak.status).toBe(400);
    const opened = cookieOf(weak, "ps_opened")!;
    expect((await a.password(req("/api/auth/password", { type: "invite", token: "b".repeat(40), password: "good-password" }, opened))).status).toBe(410); // another link can't use it
    expect((await a.password(req("/api/auth/password", { type: "invite", token: LINK, password: "good-password" }, opened))).status).toBe(200);
  });

  it("answers the same for known and unknown emails on reset", async () => {
    const a = await load();
    for (const email of ["me@x.com", "stranger@x.com"]) expect(await (await a.forgot(req("/api/auth/forgot", { email }))).json()).toEqual({ ok: true });
  });

  it("middleware renews a good cookie and sends removed people to sign in", async () => {
    const a = await load();
    const tok = await a.makeSupaSession({ id: "u1", email: "me@x.com" }, Date.now() - a.RECHECK_MS - 1);
    const cookie = `ps_session=${encodeURIComponent(tok)}`;
    expect(cookieOf(await a.mw(req("/", undefined, cookie)))).toBeTruthy();
    users = [];
    expect((await a.mw(req("/", undefined, cookie))).headers.get("location")).toBe("https://site.test/login");
    expect((await a.mw(req("/api/odds", undefined, cookie))).status).toBe(401);
  });

  it("uses the AUTH_USERS list when SUPABASE_URL isn't set", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    const a = await load();
    const r = await a.login(req("/api/auth/login", { email: "old@x.com", password: "old" }));
    expect(r.status).toBe(200);
    expect(await a.checkSession(value(r))).toEqual({ email: "old@x.com" });
    expect(calls.length).toBe(0);
    expect((await a.forgot(req("/api/auth/forgot", { email: "old@x.com" }))).status).toBe(503);
  });
});

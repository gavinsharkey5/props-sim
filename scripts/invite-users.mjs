/**
 * Invites the emails that already have a login in AUTH_USERS to the Supabase login. Passwords are never printed or sent.
 * Shows the list by default; add --send to email the invites. People already in Supabase are skipped.
 *   node --env-file=<file with AUTH_USERS, SUPABASE_URL, SUPABASE_SECRET_KEY> scripts/invite-users.mjs [--send]
 * If Vercel hides AUTH_USERS, name the emails instead: ... scripts/invite-users.mjs a@x.com b@y.com
 */
const args = process.argv.slice(2), send = args.includes("--send");
const named = args.filter((a) => !a.startsWith("--"));
const listed = (process.env.AUTH_USERS ?? "").split(/[,\n]/).map((p) => p.trim()).filter((p) => p.indexOf(":") > 0).map((p) => p.slice(0, p.indexOf(":")));
const emails = [...new Set((named.length ? named : listed).map((e) => e.trim().toLowerCase()))].filter((e) => /^\S+@\S+\.\S+$/.test(e));
if (!emails.length) { console.error("No emails found. Set AUTH_USERS or name them."); process.exit(1); }
console.log(`${emails.length} email${emails.length === 1 ? "" : "s"}:\n${emails.map((e) => `  ${e}`).join("\n")}`);
if (!send) { console.log("\nNothing sent. Add --send to email the invites."); process.exit(0); }

const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: apikey } = process.env;
if (!url || !apikey) { console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY."); process.exit(1); }
let failed = 0;
for (const email of emails) {
  const r = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/invite`, { method: "POST", headers: { apikey, "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
  const j = await r.json().catch(() => ({}));
  if (r.ok) console.log(`invited  ${email}`);
  else if (j.error_code === "email_exists") console.log(`skipped  ${email} (already there)`);
  else { failed++; console.log(`FAILED   ${email} (${r.status} ${j.error_code ?? j.msg ?? ""})`); }
}
process.exit(failed ? 1 : 0);

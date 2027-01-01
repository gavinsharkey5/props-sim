"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";

export default function LoginForm() {
  const q = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    if (r.ok) {
      const next = q.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
      return;
    }
    setErr(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Sign-in failed.");
    setBusy(false);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6 shadow-xl">
        <div className="mb-6 flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-pos text-lg font-black text-on-accent">B</span>
          <span className="text-xl font-bold tracking-tight">BuildMy<span className="text-pos">Betslip</span></span>
        </div>
        <h1 className="mb-1 text-lg font-semibold text-strong">Sign In</h1>
        <p className="mb-5 text-[13px] text-muted">This site is private.</p>
        <label className="mb-3 block">
          <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Email</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)}
            className="h-10 w-full rounded-lg border border-line bg-panel-2 px-3 outline-none focus:border-pos" />
        </label>
        <label className="mb-4 block">
          <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Password</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
            className="h-10 w-full rounded-lg border border-line bg-panel-2 px-3 outline-none focus:border-pos" />
        </label>
        {err && <p className="mb-3 text-[13px] text-neg">{err}</p>}
        <button disabled={busy} className="h-10 w-full rounded-lg bg-pos font-semibold text-on-accent disabled:opacity-60">{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}

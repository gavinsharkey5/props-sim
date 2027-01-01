"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ErrorLine, Field, LoginCard, SmallLink, Submit, post } from "./parts";

export default function LoginForm({ canReset }: { canReset: boolean }) {
  const q = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    const error = await post("/api/auth/login", { email, password });
    if (error) { setErr(error); setBusy(false); return; }
    const next = q.get("next");
    window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  };
  return (
    <LoginCard title="Sign In" note="This site is private." onSubmit={submit}>
      <Field label="Email" type="email" autoComplete="username" value={email} onChange={setEmail} />
      <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={setPassword} />
      <ErrorLine text={err} />
      <Submit busy={busy}>{busy ? "Signing in…" : "Sign in"}</Submit>
      {canReset && <SmallLink href="/login/forgot">Forgot password?</SmallLink>}
    </LoginCard>
  );
}

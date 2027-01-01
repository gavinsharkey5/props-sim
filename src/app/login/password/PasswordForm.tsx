"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { MIN_PASSWORD } from "@/lib/passwordRule";
import { ErrorLine, Field, LoginCard, SmallLink, Submit, post } from "../parts";

/** Opened from an invite or reset email. The link is only used up on submit, so mail scanners can't spend it. */
export default function PasswordForm() {
  const q = useSearchParams();
  const token = q.get("token_hash") ?? "", type = q.get("type") ?? "";
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) return setErr(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== again) return setErr("The passwords don't match.");
    setBusy(true); setErr(null);
    const error = await post("/api/auth/password", { type, token, password });
    if (error) { setErr(error); setBusy(false); return; }
    window.location.replace("/");
  };
  if (!token || (type !== "invite" && type !== "recovery")) return (
    <LoginCard title="Link Not Valid" note="Open the link from your email again, or get a new one.">
      <SmallLink href="/login/forgot">Get a new link</SmallLink>
    </LoginCard>
  );
  return (
    <LoginCard title={type === "invite" ? "Welcome" : "New Password"} note={`Pick a password, at least ${MIN_PASSWORD} characters.`} onSubmit={submit}>
      <Field label="Password" type="password" autoComplete="new-password" value={password} onChange={setPassword} />
      <Field label="Password again" type="password" autoComplete="new-password" value={again} onChange={setAgain} />
      <ErrorLine text={err} />
      <Submit busy={busy}>{busy ? "Saving…" : "Save and sign in"}</Submit>
      {type === "recovery" && <SmallLink href="/login/forgot">Get a new link</SmallLink>}
    </LoginCard>
  );
}

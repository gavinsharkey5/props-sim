"use client";
import { useState } from "react";
import { ErrorLine, Field, LoginCard, SmallLink, Submit, post } from "../parts";

export default function ForgotForm() {
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    const error = await post("/api/auth/forgot", { email });
    setErr(error); setSent(!error); setBusy(false);
  };
  if (sent) return (
    <LoginCard title="Check Your Email" note={`If ${email.trim()} has a login, a reset link is on its way.`}>
      <SmallLink href="/login">Back to sign in</SmallLink>
    </LoginCard>
  );
  return (
    <LoginCard title="Forgot Password" note="We'll email you a reset link." onSubmit={submit}>
      <Field label="Email" type="email" autoComplete="username" value={email} onChange={setEmail} />
      <ErrorLine text={err} />
      <Submit busy={busy}>{busy ? "Sending…" : "Send link"}</Submit>
      <SmallLink href="/login">Back to sign in</SmallLink>
    </LoginCard>
  );
}

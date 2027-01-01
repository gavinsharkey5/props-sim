/** The card, fields and button shared by the sign-in, forgot and set-password pages. */
export function LoginCard({ title, note, onSubmit, children }: { title: string; note?: string; onSubmit?: (e: React.FormEvent) => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6 shadow-xl">
        <div className="mb-6 flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-pos text-lg font-black text-on-accent">B</span>
          <span className="text-xl font-bold tracking-tight">BuildMy<span className="text-pos">Betslip</span></span>
        </div>
        <h1 className="mb-1 text-lg font-semibold text-strong">{title}</h1>
        {note && <p className="mb-5 text-[13px] text-muted">{note}</p>}
        {children}
      </form>
    </div>
  );
}

export function Field({ label, value, onChange, ...rest }: { label: string; value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      <input required value={value} onChange={(e) => onChange(e.target.value)} {...rest}
        className="h-10 w-full rounded-lg border border-line bg-panel-2 px-3 outline-none focus:border-pos max-sm:text-[16px]" />
    </label>
  );
}

export const ErrorLine = ({ text }: { text: string | null }) => (text ? <p role="alert" className="mb-3 text-[13px] text-neg">{text}</p> : null);

export const Submit = ({ busy, children }: { busy: boolean; children: React.ReactNode }) => (
  <button disabled={busy} className="h-10 w-full rounded-lg bg-pos font-semibold text-on-accent disabled:opacity-60">{children}</button>
);

export const SmallLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} className="mt-4 block text-center text-[13px] font-semibold text-muted hover:text-fg">{children}</a>
);

/** POST JSON; null when it worked, otherwise what to tell the person. */
export async function post(url: string, body: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return null;
    return ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Something went wrong. Try again.";
  } catch {
    return "No connection. Try again.";
  }
}

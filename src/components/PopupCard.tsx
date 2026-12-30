import Link from "next/link";
import { IX } from "./icons";

/** One pop-up in the corner. AppShell stacks them. */
export default function PopupCard({ title, onClose, link, children }: { title: string; onClose: () => void; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <div role="status" className="pointer-events-auto rounded-xl border border-line-2 bg-panel p-4 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[14px] font-semibold text-strong">{title}</h2>
        <button onClick={onClose} aria-label="Close" className="-mr-1.5 -mt-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-panel-2 hover:text-fg"><IX className="h-4 w-4" /></button>
      </div>
      {children}
      {link && <Link href={link.href} onClick={onClose} className="mt-3 flex h-9 items-center justify-center rounded-lg bg-panel-2 text-[13px] font-semibold text-strong hover:bg-line">{link.label}</Link>}
    </div>
  );
}

import type { EvalProp } from "@/lib/evaluate";
import { unverified } from "@/lib/verified";
import { cx } from "./ui";

/** Small "not verified" tag for a line whose fair odds have never been checked against Unabated. Renders nothing otherwise. */
export default function Unverified({ e, line, className }: { e: EvalProp; line?: number; className?: string }) {
  const why = e.fair ? unverified(e, line) : null; // no fair odds shown, so nothing to warn about
  return why ? <span title={why} className={cx("whitespace-nowrap font-medium text-warn", className)}>Not Verified</span> : null;
}

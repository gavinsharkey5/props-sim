import { Suspense } from "react";
import PasswordForm from "./PasswordForm";

// the address holds a one-time code, so never pass it on to another site
export const metadata = { title: "Set password · BuildMyBetslip", referrer: "no-referrer" as const };

export default function Page() {
  return <Suspense fallback={null}><PasswordForm /></Suspense>;
}

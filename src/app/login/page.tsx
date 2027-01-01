import { Suspense } from "react";
import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in · BuildMyBetslip" };

export default function Page() {
  return <Suspense fallback={null}><LoginForm /></Suspense>;
}

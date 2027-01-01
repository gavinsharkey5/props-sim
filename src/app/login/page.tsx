import { Suspense } from "react";
import { supabaseOn } from "@/lib/supabaseAuth";
import LoginForm from "./LoginForm";

<<<<<<< HEAD
export const metadata = { title: "Sign in · BuildMyBetslip" };
export const dynamic = "force-dynamic"; // reads the login settings on each visit
=======
export const metadata = { title: "Sign in · BuildMyBetslip" };
>>>>>>> claude/rename-buildmybetslip

export default function Page() {
  return <Suspense fallback={null}><LoginForm canReset={supabaseOn()} /></Suspense>;
}

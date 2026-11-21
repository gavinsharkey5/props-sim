"use client";
import { Suspense } from "react";
import EdgesPage from "@/components/edges/EdgesPage";

export default function Page() {
  return (
    <Suspense fallback={<div className="p-8 text-muted">Loading…</div>}>
      <EdgesPage />
    </Suspense>
  );
}

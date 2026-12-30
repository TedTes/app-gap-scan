"use client";
import { use } from "react";
import Route from "@/components/Route.tsx";

const SECS = ["overview", "analysis", "test", "history"];
export default function Page({ params }: { params: Promise<{ job: string; rest?: string[] }> }) {
  const p = use(params), [sec, runId] = p.rest || [];
  return <Route tab="niche" job={decodeURIComponent(p.job)} sec={SECS.includes(sec) ? sec : "overview"} runId={runId ? decodeURIComponent(runId) : null} />;
}

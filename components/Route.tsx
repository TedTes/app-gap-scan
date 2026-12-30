"use client";
// Each URL tells the store which page is open; the page then renders from the store.
import { useEffect } from "react";
import { enterRoute, useStore, type Tab } from "./store.ts";
import { Discover, AllApps, NewApps, Neglected, Watchlist, Settings } from "./Pages.tsx";
import Niche from "./Niche.tsx";

const PAGES: Record<string, () => React.ReactNode> = {
  discover: () => <Discover />, filter: () => <AllApps />, new: () => <NewApps />, abandoned: () => <Neglected />,
  watch: () => <Watchlist />, settings: () => <Settings />, niche: () => <Niche />,
};
export default function Route({ tab, job, sec, runId }: { tab: Tab; job?: string; sec?: string; runId?: string | null }) {
  const s = useStore();
  useEffect(() => { enterRoute(tab, { job, sec, runId: runId ?? null }); }, [tab, job, sec, runId, !!s.S]);
  if (!s.S || s.tab !== tab) return null;
  return <>{PAGES[tab]()}</>;
}

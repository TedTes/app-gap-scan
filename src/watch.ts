// Watchlist: niches you star. A re-check refreshes their apps (ratings, recent reviews) and
// records a summary, so the page can show what changed since the last check.
// data/watch.json: { niches: [...], checks: { "<niche>": [summary, ...] } }
import * as apple from "./apple.ts";
import { recent } from "./pipeline.ts";
import { loadMarkets } from "./market.ts";
import { perMonth, isSpiking, isAbandoned } from "./signals.ts";
import { has, load, save, checkStop } from "./util.ts";
import type { App, Log } from "./types.ts";

export interface WatchSummary { at: string; apps: number; rate: number; ratings: number; spiking: string[]; abandoned: string[] }
export interface Watch { niches: string[]; checks: Record<string, WatchSummary[]> }

export const loadWatch = (): Watch => (has("watch.json") ? load<Watch>("watch.json") : { niches: [], checks: {} });

export function toggleWatch(job: string): Watch {
  const w = loadWatch();
  w.niches = w.niches.includes(job) ? w.niches.filter((j) => j !== job) : [...w.niches, job];
  save("watch.json", w);
  return w;
}

/** Apps of a niche: those labelled with it, plus its filled market. */
export function nicheApps(apps: App[], job: string): App[] {
  const ids = new Set(loadMarkets()[job]?.ids ?? []);
  return apps.filter((a) => a.kind !== "companion" && (a.job === job || ids.has(a.id)));
}

export function summarize(apps: App[]): WatchSummary {
  return {
    at: new Date().toISOString(), apps: apps.length,
    rate: Math.round(apps.reduce((n, a) => n + (perMonth(a) ?? 0), 0)),
    ratings: apps.reduce((n, a) => n + a.ratingCount, 0),
    spiking: apps.filter((a) => isSpiking(a)).map((a) => a.id),
    abandoned: apps.filter((a) => isAbandoned(a)).map((a) => a.id),
  };
}

export async function watchCheck(log: Log = console.log): Promise<void> {
  const w = loadWatch();
  if (!w.niches.length) { log("Nothing on the watchlist. Star a niche on the groups page first."); return; }
  let apps = load<App[]>("apps.json");
  const ids = [...new Set(w.niches.flatMap((j) => nicheApps(apps, j).map((a) => a.id)))];
  log(`Re-checking ${w.niches.length} watched niche${w.niches.length === 1 ? "" : "s"}: ${ids.length} apps`);
  // Fresh rating counts and update dates.
  const fresh = new Map((await apple.lookup(ids, log)).map((d) => [d.id, d]));
  for (const a of apps) { const d = fresh.get(a.id); if (d) Object.assign(a, { ratingCount: d.ratingCount, rating: d.rating, lastUpdate: d.lastUpdate }); }
  save("apps.json", apps);
  checkStop();
  await recent({ ids, force: true }, log);
  apps = load<App[]>("apps.json");
  for (const job of w.niches) {
    const s = summarize(nicheApps(apps, job));
    (w.checks[job] ??= []).push(s);
    w.checks[job] = w.checks[job].slice(-12);
    log(`${job}: ≈${s.rate} 1–2★ reviews/mo, ${s.spiking.length} spiking, ${s.abandoned.length} abandoned`);
  }
  save("watch.json", w);
}

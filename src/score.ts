import { MIN_RATINGS, MAX_STARS, MIN_LOW_SHARE, SIGNAL, STALE_MONTHS, RECENT_MIN_REVIEWS } from "./config.ts";
import type { App, ClassifiedApp, FilterOptions, JobGroup, RankedApp } from "./types.ts";

const monthsSince = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / (30.44 * 864e5) : 0);
export const hasRecent = (a: App) => !!a.recent && a.recent.count >= RECENT_MIN_REVIEWS;

// Gap score = how many people use it × how unhappy they are.
// recent: ratings × share of 1–2★ in the latest reviews
// stars:  ratings × (5 − stars) ÷ 4
export function gapScore(a: App, signal: "recent" | "stars"): number {
  if (signal === "recent" && hasRecent(a)) return Math.round(a.ratingCount * a.recent!.share);
  return Math.round((a.ratingCount * (5 - a.rating)) / 4);
}

export function filterRank(apps: App[], opts: FilterOptions = {}): RankedApp[] {
  const { minRatings = MIN_RATINGS, maxStars = MAX_STARS, minLowShare = MIN_LOW_SHARE, categories = null } = opts;
  const signal = opts.signal ?? (apps.some(hasRecent) ? SIGNAL : "stars");
  return apps
    .filter((a) => a.ratingCount >= minRatings && a.rating > 0)
    .filter((a) => (opts.aiOnly ? a.ai === "core" : !categories || (a.category !== null && categories.includes(a.category))))
    .filter((a) => (signal === "recent" ? hasRecent(a) && a.recent!.share >= minLowShare : a.rating <= maxStars))
    .map((a) => {
      const months = Math.round(monthsSince(a.lastUpdate));
      return { ...a, gapScore: gapScore(a, signal), monthsSinceUpdate: months, stale: months > STALE_MONTHS };
    })
    .sort((a, b) => b.gapScore - a.gapScore);
}

// Group classified apps by the job they do; real products only.
export function groupByJob(classified: ClassifiedApp[]): JobGroup[] {
  const groups: Record<string, JobGroup> = {};
  for (const a of classified) {
    if (a.kind !== "product") continue;
    groups[a.job] ??= { job: a.job, apps: [], gapScore: 0 };
    groups[a.job].apps.push(a);
    groups[a.job].gapScore += a.gapScore;
  }
  return Object.values(groups).sort(
    (a, b) => Number(b.apps.length > 1) - Number(a.apps.length > 1) || b.gapScore - a.gapScore,
  );
}

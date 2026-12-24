import { MIN_RATINGS, MAX_STARS, MIN_LOW_SHARE, SIGNAL, STALE_MONTHS, RECENT_MIN_REVIEWS } from "./config.ts";
import type { App, ClassifiedApp, FilterOptions, JobGroup, Mood, RankedApp } from "./types.ts";

const monthsSince = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / (30.44 * 864e5) : 0);
export const hasRecent = (a: App) => !!a.recent && a.recent.count >= RECENT_MIN_REVIEWS;

export const DEFAULT_STARS = [1, 2];
const isLowOnly = (stars: number[]) => stars.length === 2 && stars.includes(1) && stars.includes(2);
export const moodOf = (stars: number[]): Mood => (stars.every((s) => s <= 2) ? "unhappy" : stars.every((s) => s >= 4) ? "loved" : "mixed");

/** Share of an app's latest reviews with the chosen stars; null if we can't tell (older data without the full breakdown). */
export function starShare(a: App, stars: number[] = DEFAULT_STARS): number | null {
  if (!hasRecent(a)) return null;
  const r = a.recent!;
  if (r.hist) return stars.reduce((n, s) => n + (r.hist![s - 1] || 0), 0) / r.count;
  return isLowOnly(stars) ? r.share : null;
}

// Gap score = how many people use it × how unhappy they are.
// recent: ratings × share of 1–2★ in the latest reviews
// stars:  ratings × (5 − stars) ÷ 4
export function gapScore(a: App, signal: "recent" | "stars", stars: number[] = DEFAULT_STARS): number {
  const share = signal === "recent" ? starShare(a, stars) : null;
  if (share !== null) return Math.round(a.ratingCount * share);
  return Math.round((a.ratingCount * (5 - a.rating)) / 4);
}

// Same matching as the page: every word must appear in the name or category. Words of 1–2
// letters must start a word (so "ai" doesn't hit "email"); "ai" also matches apps tagged as AI.
export function matchesQuery(a: App, query: string): boolean {
  const hay = `${a.name} ${a.category ?? ""}`;
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) =>
    (w === "ai" && a.ai === "core") ||
    (w.length <= 2 ? new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(hay) : hay.toLowerCase().includes(w)));
}

export function filterRank(apps: App[], opts: FilterOptions = {}): RankedApp[] {
  const { minRatings = MIN_RATINGS, maxStars = MAX_STARS, minLowShare = MIN_LOW_SHARE, categories = null } = opts;
  const stars = opts.stars?.length ? opts.stars : DEFAULT_STARS;
  const signal = opts.signal ?? (apps.some(hasRecent) ? SIGNAL : "stars");
  return apps
    .filter((a) => a.ratingCount >= minRatings && (opts.maxRatings == null || a.ratingCount < opts.maxRatings) && a.rating > 0)
    .filter((a) => (opts.query?.trim() ? matchesQuery(a, opts.query) : opts.aiOnly ? a.ai === "core" : !categories || (a.category !== null && categories.includes(a.category))))
    .filter((a) => { if (signal !== "recent") return a.rating <= maxStars; const sh = starShare(a, stars); return sh !== null && sh >= minLowShare; })
    .map((a) => {
      const months = Math.round(monthsSince(a.lastUpdate));
      return { ...a, gapScore: gapScore(a, signal, stars), monthsSinceUpdate: months, stale: months > STALE_MONTHS };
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

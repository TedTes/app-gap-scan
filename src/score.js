import { MIN_RATINGS, MAX_STARS, STALE_MONTHS } from "./config.js";

const monthsSince = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / (30.44 * 864e5) : 0);

// gapScore = ratings weighted by how far the app sits below 5 stars.
// A 3.0-star app with 100K ratings scores 50K; a 4.5-star app with 100K scores 12.5K.
export const gapScore = (a) => Math.round((a.ratingCount * (5 - a.rating)) / 4);

export function filterRank(apps, { minRatings = MIN_RATINGS, maxStars = MAX_STARS, categories = null } = {}) {
  return apps
    .filter((a) => a.ratingCount >= minRatings && a.rating > 0 && a.rating <= maxStars)
    .filter((a) => !categories || categories.includes(a.category))
    .map((a) => {
      const months = Math.round(monthsSince(a.lastUpdate));
      return { ...a, gapScore: gapScore(a), monthsSinceUpdate: months, stale: months > STALE_MONTHS };
    })
    .sort((a, b) => b.gapScore - a.gapScore);
}

// Group classified apps by the job they do; real products only.
export function groupByJob(classified) {
  const groups = {};
  for (const a of classified) {
    if (a.kind !== "product") continue;
    (groups[a.job] ||= { job: a.job, apps: [], gapScore: 0 });
    groups[a.job].apps.push(a);
    groups[a.job].gapScore += a.gapScore;
  }
  return Object.values(groups).sort((a, b) => (b.apps.length > 1) - (a.apps.length > 1) || b.gapScore - a.gapScore);
}

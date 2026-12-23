import { COUNTRY, CHART_LIMIT, DELAY_MS } from "./config.js";
import { getJSON, sleep, chunk } from "./util.js";

const asArray = (x) => (Array.isArray(x) ? x : x ? [x] : []);

// 1. Charts: app ids in one category's top free / top paid list.
export const chartUrl = (feed, genreId, limit = CHART_LIMIT) =>
  `https://itunes.apple.com/${COUNTRY}/rss/${feed}/limit=${limit}/genre=${genreId}/json`;

export async function chartIds(feed, genreId) {
  const r = await getJSON(chartUrl(feed, genreId));
  if (!r.ok) return { ok: false, status: r.status, error: r.error, ids: [] };
  const ids = asArray(r.json?.feed?.entry)
    .map((e) => e?.id?.attributes?.["im:id"])
    .filter(Boolean);
  return { ok: true, ids };
}

// Fallback: Apple's newer charts feed has no category filter, so we take the
// overall top lists and keep apps whose genre matches after the lookup step.
export const fallbackUrl = (kind) =>
  `https://rss.marketingtools.apple.com/api/v2/${COUNTRY}/apps/${kind}/100/apps.json`;

export async function fallbackIds() {
  const ids = [];
  for (const kind of ["top-free", "top-paid"]) {
    const r = await getJSON(fallbackUrl(kind));
    if (r.ok) ids.push(...asArray(r.json?.feed?.results).map((a) => a.id));
    await sleep(DELAY_MS);
  }
  return ids;
}

// 2. Lookup: details for many apps per call.
export const lookupUrl = (ids) => `https://itunes.apple.com/lookup?id=${ids.join(",")}&country=${COUNTRY}`;

export async function lookup(ids) {
  const out = [];
  for (const group of chunk(ids, 50)) {
    const r = await getJSON(lookupUrl(group));
    if (r.ok) out.push(...asArray(r.json?.results));
    else console.warn(`  lookup failed (HTTP ${r.status}) for ${group.length} ids`);
    await sleep(DELAY_MS);
  }
  return out.map((a) => ({
    id: String(a.trackId),
    name: a.trackName,
    developer: a.sellerName,
    genre: a.primaryGenreName,
    genreIds: a.genreIds || [],
    price: Number(a.price || 0),
    rating: Number(a.averageUserRating || 0),
    ratingCount: Number(a.userRatingCount || 0),
    ratingCurrentVersion: a.averageUserRatingForCurrentVersion ?? null,
    lastUpdate: a.currentVersionReleaseDate || null,
    released: a.releaseDate || null,
    url: a.trackViewUrl || null,
  }));
}

// 4. Reviews: recent reviews, ~50 per page.
export const reviewsUrl = (id, page) =>
  `https://itunes.apple.com/${COUNTRY}/rss/customerreviews/page=${page}/id=${id}/sortBy=mostRecent/json`;

export function parseReviews(json) {
  // Page 1 can start with an app-info entry; real reviews have a rating.
  return asArray(json?.feed?.entry)
    .filter((e) => e?.["im:rating"])
    .map((e) => ({
      id: String(e.id?.label ?? ""),
      rating: Number(e["im:rating"].label),
      version: e["im:version"]?.label ?? null,
      title: e.title?.label ?? "",
      text: e.content?.label ?? "",
      date: e.updated?.label ?? null,
    }));
}

export async function reviews(id, pages) {
  const all = [];
  for (let p = 1; p <= pages; p++) {
    const r = await getJSON(reviewsUrl(id, p));
    if (!r.ok) break;
    const batch = parseReviews(r.json);
    if (!batch.length) break;
    all.push(...batch);
    await sleep(DELAY_MS);
  }
  const seen = new Set();
  return all.filter((r) => r.id && !seen.has(r.id) && seen.add(r.id));
}

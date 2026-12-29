import { CHART_LIMIT, DELAY_MS } from "./config.ts";
import { getJSON, sleep, chunk, checkStop, getCountry } from "./util.ts";
import type { App, Review } from "./types.ts";

const asArray = <T>(x: T | T[] | undefined | null): T[] => (Array.isArray(x) ? x : x ? [x] : []);

// Charts: app ids in one category's top free / top paid list.
export const chartUrl = (feed: string, genreId: number, limit = CHART_LIMIT) =>
  `https://itunes.apple.com/${getCountry()}/rss/${feed}/limit=${limit}/genre=${genreId}/json`;

export async function chartIds(feed: string, genreId: number, limit = CHART_LIMIT) {
  const r = await getJSON(chartUrl(feed, genreId, limit));
  if (!r.ok) return { ok: false as const, status: r.status, ids: [] as string[] };
  const ids: string[] = asArray<any>(r.json?.feed?.entry).map((e) => e?.id?.attributes?.["im:id"]).filter(Boolean);
  return { ok: true as const, status: r.status, ids };
}

// Fallback: Apple's newer charts feed has no category filter, so we take the
// overall top lists and keep apps whose genre matches after the lookup.
export const fallbackUrl = (kind: string) => `https://rss.marketingtools.apple.com/api/v2/${getCountry()}/apps/${kind}/100/apps.json`;

export async function fallbackIds(): Promise<string[]> {
  const ids: string[] = [];
  for (const kind of ["top-free", "top-paid"]) {
    const r = await getJSON(fallbackUrl(kind));
    if (r.ok) ids.push(...asArray<any>(r.json?.feed?.results).map((a) => String(a.id)));
    await sleep(DELAY_MS);
  }
  return ids;
}

// Lookup: details for many apps per call.
export const lookupUrl = (ids: string[]) => `https://itunes.apple.com/lookup?id=${ids.join(",")}&country=${getCountry()}`;

// "core": the app is about AI (in its name, or the opening of its description).
// "mentions": AI appears somewhere in the description. Plain pattern matching, no model.
const AI_IN_NAME = /\b(AI|A\.I\.)\b|GPT|[Cc]hat ?[Bb]ot|\bLLM\b/;
const AI_IN_TEXT = /\b(AI|A\.I\.)\b|GPT|[Cc]hat ?[Bb]ot|\bLLM\b|[Aa]rtificial [Ii]ntelligence|AI-powered|[Mm]achine [Ll]earning/;
export function aiTag(name: string, description: string): App["ai"] {
  if (AI_IN_NAME.test(name || "") || AI_IN_TEXT.test((description || "").slice(0, 400))) return "core";
  return AI_IN_TEXT.test(description || "") ? "mentions" : null;
}

type Details = Omit<App, "category">;
function toApp(a: any): Details {
  return {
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
    blurb: String(a.description || "").replace(/\s+/g, " ").slice(0, 300),
    ai: aiTag(a.trackName, a.description),
  };
}

export async function lookup(ids: string[], log: (m: string) => void = () => {}): Promise<Details[]> {
  const out: any[] = [];
  for (const group of chunk(ids, 50)) {
    checkStop();
    const r = await getJSON(lookupUrl(group));
    if (r.ok) out.push(...asArray(r.json?.results));
    else log(`lookup failed (HTTP ${r.status}) for ${group.length} ids`);
    await sleep(DELAY_MS);
  }
  return out.map(toApp);
}

// App Store search: same fields as the lookup. Finds apps outside the top charts.
export const searchUrl = (term: string, limit = 200) =>
  `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=software&country=${getCountry()}&limit=${limit}`;

export async function search(term: string): Promise<{ ok: boolean; status: number; apps: Details[] }> {
  const r = await getJSON(searchUrl(term));
  if (!r.ok) return { ok: false, status: r.status, apps: [] };
  return { ok: true, status: r.status, apps: asArray<any>(r.json?.results).filter((a) => a.trackId).map(toApp) };
}

// Reviews: recent reviews, ~50 per page.
export const reviewsUrl = (id: string, page: number, country = getCountry()) =>
  `https://itunes.apple.com/${country}/rss/customerreviews/page=${page}/id=${id}/sortBy=mostRecent/json`;

export function parseReviews(json: any): Review[] {
  // Page 1 can start with an app-info entry; real reviews have a rating.
  return asArray<any>(json?.feed?.entry)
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

// One more page of reviews (for the deeper check of busy apps).
export async function reviewsPage(id: string, page: number): Promise<Review[]> {
  checkStop();
  const r = await getJSON(reviewsUrl(id, page));
  await sleep(DELAY_MS);
  return r.ok ? parseReviews(r.json) : [];
}

/** Newest reviews, up to `pages` × 50. With `since` (ms), stops once a page reaches older reviews. */
export async function reviews(id: string, pages: number, since?: number, country?: string): Promise<Review[]> {
  const all: Review[] = [];
  for (let p = 1; p <= pages; p++) {
    checkStop();
    const r = await getJSON(reviewsUrl(id, p, country));
    if (!r.ok) break;
    const batch = parseReviews(r.json);
    if (!batch.length) break;
    all.push(...batch);
    if (since && batch.some((x) => x.date && Date.parse(x.date) < since)) { await sleep(DELAY_MS); break; }
    await sleep(DELAY_MS);
  }
  const seen = new Set<string>();
  return all.filter((r) => r.id && !seen.has(r.id) && !!seen.add(r.id));
}

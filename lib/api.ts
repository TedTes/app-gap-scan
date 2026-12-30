// Read queries over the data, using the same engine as the page. The HTTP read API (/api/v1/…) and
// the MCP tools both call these, so a browser, a script and an agent all get the same answers.
import * as Engine from "./engine.ts";
const E: any = Engine; // engine.ts is loosely typed by design
import { appViews, marketsState, type AppView } from "./view.ts";
import { listRuns, readRun } from "./runs.ts";
import { countThemes, extras } from "./report.ts";
import { getCategories } from "./pipeline.ts";
import { loadOr, dkey } from "./util.ts";
import { store } from "./store.ts";
import { MIN_RATINGS, MIN_LOW_SHARE } from "./config.ts";
import type { App } from "./types.ts";


export interface Filters {
  /** App Store categories to include (default: the ones you collect). */
  categories?: string[];
  minRatings?: number;
  maxRatings?: number | null;
  /** Minimum share of recent reviews with the chosen stars, 0–1 (default 0.55). */
  minShare?: number;
  /** Time window in days: 30, 90, 180 or 365; 0 = every checked review (default 90). */
  window?: number;
  /** Which stars count as the signal (default [1, 2] = unhappy). */
  stars?: number[];
}

// One load per call: the app views, markets, runs, top-grossing time.
function data() {
  const apps = loadOr<App[]>("apps.json", []);
  const views = appViews(apps);
  const runs = listRuns();
  const grossingAt = loadOr<{ grossingAt?: string }>("settings.json", {}).grossingAt ?? null;
  return { apps, views, markets: marketsState(apps), runs, grossingAt };
}
const ctxOf = (f: Filters) => ({ stars: f.stars?.length ? f.stars : [1, 2], win: f.window ?? 90 });
const pct = (x: number | null | undefined) => (x == null ? null : Math.round(x * 1000) / 10);
const r1 = (x: number | null | undefined) => (x == null ? null : Math.round(x * 10) / 10);

function passing(views: AppView[], f: Filters) {
  const ctx = ctxOf(f);
  const cats = new Set(f.categories?.length ? f.categories : getCategories());
  const flt = { signal: "recent", minRatings: f.minRatings ?? MIN_RATINGS, maxRatings: f.maxRatings ?? null, minShare: f.minShare ?? MIN_LOW_SHARE, maxStars: 5 };
  return views.filter((a) => E.passes(a, flt, ctx, (x: AppView) => cats.has(x.category ?? "")))
    .map((a) => ({ ...a, gap: E.gap(a, ctx, "recent") }));
}
const appBrief = (a: AppView, ctx: { stars: number[]; win: number }) => ({
  id: a.id, name: a.name, developer: a.dev, category: a.category, niche: a.job, ratings: a.ratingCount, stars: r1(a.rating),
  unhappySharePct: pct(E.share(a, ctx)), unhappyPerMonth: r1(E.perMonth(a, ctx)?.v), spiking: !!E.spike(a, ctx),
  neglected: !!E.abandoned(a), monthsSinceUpdate: a.upd == null ? null : Math.round(a.upd / 30.4), topGrossingRank: a.gross || null,
  appStoreUrl: `https://apps.apple.com/app/id${a.id}`,
});

/** Niches ranked by Opening score, built from the apps that pass the filters. */
export function niches(f: Filters & { limit?: number; sort?: "open" | "unhappy" } = {}) {
  const d = data(), ctx = ctxOf(f), pass = passing(d.views, f);
  const r = E.groups(pass, { markets: d.markets, grossingAt: d.grossingAt, runs: d.runs, apps: d.views }, ctx, f.sort ?? "open", (a: any) => a.gap);
  return {
    filters: { categories: f.categories?.length ? f.categories : getCategories(), minRatings: f.minRatings ?? MIN_RATINGS, maxRatings: f.maxRatings ?? null,
      minSharePct: pct(f.minShare ?? MIN_LOW_SHARE), windowDays: ctx.win, stars: ctx.stars },
    appsPassing: pass.length, unlabelledApps: r.unlabelled,
    niches: r.groups.slice(0, f.limit ?? 25).map((g: any) => {
      const vals = E.monthlyShare(g.apps, ctx), last = d.runs.find((x) => x.job === g.job);
      return {
        niche: g.job, openingScore: g.open.score,
        scoreParts: { demand: Math.round(g.open.demand * 100), money: Math.round(g.open.money * 100), weakBestCompetitor: Math.round(g.open.weak * 100), switching: Math.round(g.open.sw * 100), bigPlayers: g.open.big < 1 },
        unhappyReviewsPerMonth: Math.round(g.open.rate), bestApp: g.open.bestName, bestAppUnhappySharePct: pct(g.open.bestShare), bestFromFullMarketSearch: g.open.fromMarket,
        switchingPct: pct(g.open.switching), trend12mo: E.trend(vals) || "not enough data",
        apps: g.apps.length, weakEvidence: g.weak, spiking: g.apps.filter((a: AppView) => E.spike(a, ctx)).length,
        neglected: g.apps.filter(E.abandoned).length, onTopGrossing: g.open.grossN, lastAnalysis: last ? { runId: last.id, at: last.at } : null,
      };
    }),
  };
}

/** Apps first released in the last 12 months (whatever the filters), by ratings gained per month since launch. */
export function newApps({ limit = 25, sort = "pace", stars }: { limit?: number; sort?: "pace" | "newest" | "unhappy" | "ratings"; stars?: number[] } = {}) {
  const ctx = { stars: stars?.length ? stars : [1, 2], win: 90 };
  const list = data().views.filter(E.isNew).map((a) => ({ a, pace: E.pace(a), sh: E.share90(a, ctx) }));
  const key = { pace: (x: any) => x.pace, newest: (x: any) => -x.a.rel, unhappy: (x: any) => x.sh ?? -1, ratings: (x: any) => x.a.ratingCount }[sort];
  list.sort((x, y) => key(y) - key(x));
  return { total: list.length, apps: list.slice(0, limit).map((x) => ({ ...appBrief(x.a, ctx), daysSinceRelease: x.a.rel, early: x.a.rel! < 91,
    ratingsPerMonth: Math.round(x.pace), unhappySharePct90d: pct(x.sh) })) };
}

/** Apps not updated for 12+ months that people still review (5+ reviews in 90 days), whatever the filters. */
export function neglectedApps({ limit = 25, sort = "recent", stars }: { limit?: number; sort?: "recent" | "unhappy" | "old" | "ratings"; stars?: number[] } = {}) {
  const ctx = { stars: stars?.length ? stars : [1, 2], win: 90 };
  const list = data().views.filter((a) => a.kind !== "companion" && E.abandoned(a)).map((a) => ({ a, ab: E.abandoned(a), sh: E.share90(a, ctx) }));
  const key = { recent: (x: any) => x.ab.n, unhappy: (x: any) => x.sh ?? -1, old: (x: any) => x.a.upd, ratings: (x: any) => x.a.ratingCount }[sort];
  list.sort((x, y) => key(y) - key(x));
  return { total: list.length, apps: list.slice(0, limit).map((x) => ({ ...appBrief(x.a, ctx), reviews90d: x.ab.n, unhappySharePct90d: pct(x.sh) })) };
}

/** Everything about one niche: score, every app in it, trend, saved analyses. */
export function nicheOverview(niche: string, f: Filters = {}) {
  const d = data(), ctx = ctxOf(f);
  const job = niche.trim().toLowerCase();
  const ids = new Set(d.markets[job]?.ids ?? []);
  const apps = d.views.filter((a) => a.kind !== "companion" && (a.job === job || ids.has(a.id)));
  if (!apps.length) {
    const known = [...new Set(d.views.map((a) => a.job).filter(Boolean))] as string[];
    const near = known.filter((k) => k.includes(job) || job.includes(k)).slice(0, 8);
    return { error: `No niche "${niche}".`, didYouMean: near };
  }
  const passIds = new Set(passing(d.views, f).map((a) => a.id));
  const g = { job, apps };
  const o = E.opening(g, { markets: d.markets, grossingAt: d.grossingAt, runs: d.runs, apps: d.views }, ctx);
  const vals = E.monthlyShare(apps, ctx);
  return {
    niche: job, openingScore: o.score,
    scoreParts: { demand: Math.round(o.demand * 100), money: Math.round(o.money * 100), weakBestCompetitor: Math.round(o.weak * 100), switching: Math.round(o.sw * 100), bigPlayers: o.big < 1 },
    unhappyReviewsPerMonth: Math.round(o.rate), bestApp: o.bestName, bestAppUnhappySharePct: pct(o.bestShare), switchingPct: pct(o.switching),
    monthlyUnhappySharePct: vals.map(pct), trend12mo: E.trend(vals) || "not enough data",
    fullMarketSearched: !!d.markets[job], windowDays: ctx.win,
    apps: apps.map((a) => ({ ...appBrief(a, ctx), passesFilters: passIds.has(a.id) })).sort((x, y) => (y.unhappyPerMonth ?? -1) - (x.unhappyPerMonth ?? -1)),
    analyses: d.runs.filter((r) => r.job === job).map((r) => ({ runId: r.id, at: r.at, reviews: r.reviews, apps: r.apps.length, topTheme: r.topTheme })),
  };
}

/** A saved analysis, compact: the problems (with what a newcomer can do), praise, switching, requests, who's asking. */
export function analysis(niche: string, runId?: string) {
  const job = niche.trim().toLowerCase();
  const meta = runId ? listRuns().find((r) => r.id === runId) : listRuns().find((r) => r.job === job);
  if (!meta) return { error: `No saved analysis for "${niche}" yet.` };
  const g = readRun(meta.id).labelled;
  const themes = countThemes(g), x = extras(g);
  return {
    niche: meta.job, runId: meta.id, at: meta.at, reviews: meta.reviews, apps: meta.apps.map((a) => a.name), stars: meta.stars, days: meta.days ?? null,
    problems: themes.filter((t) => t.kind === "problem").map((t) => ({ theme: t.label, reviews: t.reviews, apps: t.apps, last90Days: t.last90,
      whatToDo: t.action, move: t.move, effort: t.effort, example: t.example, themeId: t.id })),
    praise: themes.filter((t) => t.kind === "praise").map((t) => ({ theme: t.label, reviews: t.reviews, example: t.example })),
    switching: x.switching, featureRequests: x.requests, whoIsAsking: x.who,
  };
}

/** Recent review texts for an app or a niche: from the stored re-checks, or from saved analyses. */
export async function reviews(q: { appId?: string; niche?: string; stars?: number[]; days?: number; contains?: string; limit?: number }) {
  const stars = q.stars?.length ? q.stars : [1, 2, 3, 4, 5];
  const limit = Math.min(q.limit ?? 40, 200);
  const views = data().views;
  const ids = q.appId ? [String(q.appId)] : q.niche ? views.filter((a) => a.job === q.niche!.trim().toLowerCase() && a.kind !== "companion").map((a) => a.id) : [];
  if (!ids.length) return { error: q.niche ? `No niche "${q.niche}".` : "Give appId or niche." };
  const name = new Map(views.map((a) => [a.id, a.name]));
  const out: any[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const f = await store.getAsync<{ at: string; reviews: any[] }>(dkey(`reviews/${id}.json`));
    if (f) for (const r of f.reviews) out.push({ appId: id, app: name.get(id), ...r });
    else missing.push(id);
  }
  // Apps re-checked before texts were kept: use the reviews saved with analyses.
  if (missing.length) {
    const want = new Set(missing), seen = new Set(out.map((r) => r.id));
    for (const m of listRuns()) {
      if (!m.apps.some((a) => want.has(a.id))) continue;
      for (const r of readRun(m.id).labelled.reviews) if (want.has(r.appId) && !seen.has(r.id)) { seen.add(r.id); out.push({ appId: r.appId, app: name.get(r.appId), id: r.id, rating: r.rating, date: r.date, title: r.title, text: r.text }); }
    }
  }
  const cut = q.days ? Date.now() - q.days * 864e5 : 0, words = (q.contains || "").toLowerCase().split(/\s+/).filter(Boolean);
  const pick = out.filter((r) => stars.includes(r.rating) && (!cut || (r.date && Date.parse(r.date) >= cut))
    && words.every((w) => `${r.title} ${r.text}`.toLowerCase().includes(w)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { total: pick.length, appsWithoutTexts: missing.filter((id) => !out.some((r) => r.appId === id)).length, reviews: pick.slice(0, limit) };
}

/** What data there is: counts and freshness, so an agent knows what it's working with. */
export function status() {
  const d = data();
  return {
    apps: d.apps.length, withReviewDates: d.views.filter((a) => a.rv?.length).length,
    lastReviewCheck: d.apps.map((a) => a.recent?.checkedAt).filter(Boolean).sort().pop() ?? null,
    topGrossingCheckedAt: d.grossingAt, categories: getCategories(), analyses: d.runs.length,
    niches: new Set(d.views.map((a) => a.job).filter(Boolean)).size,
  };
}

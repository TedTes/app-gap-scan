// What the server does, independent of the web framework: the page's state, analyses, evidence,
// background jobs and every change (POST). Next.js route handlers (app/api/…) call these.
import * as pipeline from "./pipeline.ts";
import { countThemes, extras, detail, compareRuns } from "./report.ts";
import { hasRecent } from "./score.ts";
import { fillMarket } from "./market.ts";
import { labelApps, needsLabel } from "./niches.ts";
import { listRuns, openRun, migrateCurrent, readRun } from "./runs.ts";
import { loadWatch, toggleWatch, watchCheck } from "./watch.ts";
import { generateKit, updateKit, loadTests, verdict } from "./tests.ts";
import { appViews, marketsState } from "./view.ts";
import { ALL_CATEGORIES, MIN_RATINGS, MAX_STARS, MIN_LOW_SHARE, SIGNAL, CLASSIFY_TOP, ANALYZE_MAX, RECENT_MIN_RATINGS } from "./config.ts";
import * as llm from "./llm.ts";
import type { App, LabelledGroup, Log } from "./types.ts";
import { stopFlag, StopError, getCountry, setCountry, dkey } from "./util.ts";
import { store } from "./store.ts";

// PUBLIC=1: a read-only copy for anyone (hosted). Every change needs ADMIN_TOKEN as a Bearer token;
// without ADMIN_TOKEN set, nothing can change at all.
export const PUBLIC = process.env.PUBLIC === "1" || process.env.PUBLIC === "true";
const ADMIN = process.env.ADMIN_TOKEN || "";
export const isAdmin = (authorization: string | null) => !PUBLIC || (!!ADMIN && authorization === `Bearer ${ADMIN}`);

// The store loads once per server process; the first local start also keeps a run from before history existed.
const g = globalThis as any;
export function ready(): Promise<void> {
  return (g.__swReady ??= store.init().then(() => { if (!PUBLIC) migrateCurrent(); }));
}

// A small per-visitor limit for the hosted read API and MCP endpoint: 60 requests a minute.
const hits: Map<string, { n: number; t: number }> = (g.__swHits ??= new Map());
export function limited(ip: string): boolean {
  if (!PUBLIC) return false;
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > 60000) { hits.set(ip, { n: 1, t: now }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > 60;
}

const read = <T>(name: string): T | null => store.get<T>(dkey(name)) ?? null;

// One background job at a time; the page polls /api/job for its log. Kept on globalThis so it
// survives the dev server reloading modules.
export type Job = { running: boolean; name: string; log: string[]; error: string | null; stopped: boolean };
export const job = (): Job => (g.__swJob ??= { running: false, name: "", log: [], error: null, stopped: false });
function start(name: string, fn: (log: Log) => Promise<unknown>): boolean {
  if (job().running) return false;
  const j: Job = (g.__swJob = { running: true, name, log: [], error: null, stopped: false });
  stopFlag.requested = false;
  const log: Log = (m) => { j.log.push(String(m)); console.log("  " + m); };
  fn(log)
    .catch((e: Error) => {
      if (e instanceof StopError) { j.stopped = true; log("Stopped."); }
      else { j.error = e.message; log("Error: " + e.message); }
    })
    .finally(() => { j.running = false; void store.flush(); });
  return true;
}

export function state() {
  const apps = read<App[]>("apps.json") || [];
  const labelled = read<LabelledGroup[]>("labelled.json") || [];
  const recentCount = apps.filter(hasRecent).length;
  const watch = loadWatch();
  return {
    readOnly: PUBLIC,
    defaults: {
      minRatings: MIN_RATINGS, maxStars: MAX_STARS, minLowShare: MIN_LOW_SHARE, limit: CLASSIFY_TOP, analyzeMax: ANALYZE_MAX,
      signal: recentCount ? SIGNAL : "stars",
    },
    categories: pipeline.getCategories(),
    allCategories: Object.keys(ALL_CATEGORIES),
    llm: llm.status(),
    recent: {
      checked: recentCount,
      attempted: apps.filter((a) => a.recent).length,
      withHist: apps.filter((a) => hasRecent(a) && a.recent!.hist).length,
      eligible: apps.filter((a) => a.ratingCount >= RECENT_MIN_RATINGS).length,
      lastChecked: apps.map((a) => a.recent?.checkedAt).filter(Boolean).sort().pop() ?? null,
    },
    ai: { tagged: apps.some((a) => a.ai !== undefined), core: apps.filter((a) => a.ai === "core").length, fromSearch: apps.filter((a) => a.source === "search").length },
    apps: appViews(apps),
    country: getCountry(),
    tests: Object.fromEntries(Object.entries(loadTests()).map(([j, k]) => [j, { ...k, verdict: verdict(k) }])),
    watch: {
      niches: watch.niches,
      lastAt: Object.values(watch.checks).flat().map((c) => c.at).sort().pop() ?? null,
      items: watch.niches.map((job) => {
        const list = watch.checks[job] || [], last = list.at(-1) ?? null, prev = list.at(-2) ?? null;
        return { job, last, prev, newSpikes: last ? last.spiking.filter((id) => !prev?.spiking.includes(id)).length : 0 };
      }),
    },
    grossing: { at: (read<{ grossingAt?: string }>("settings.json") || {}).grossingAt ?? null, on: apps.filter((a) => a.grossing).length },
    markets: marketsState(apps),
    niches: { labelled: apps.filter((a) => a.job).length, missing: apps.filter(needsLabel).length },
    runs: listRuns(),
    results: labelled.map(resultView),
  };
}

// Everything the page shows for one analysis (the current one, or any saved run).
export function resultView(g: LabelledGroup) {
  return {
    runId: g.runId ?? null,
    job: g.category, stars: g.stars ?? [1, 2], mood: g.mood ?? "unhappy",
    reviews: g.reviews.length,
    apps: new Set(g.reviews.map((r) => r.appId)).size,
    days: g.days ?? null, play: g.reviews.filter((r) => r.source === "play").length,
    themes: countThemes(g),
    ...extras(g),
    ...detail(g),
    appIds: [...new Set(g.reviews.map((r) => r.appId))],
    compare: previousRun(g),
  };
}

// The run of the same niche just before this one, compared (null if none).
function previousRun(g: LabelledGroup) {
  if (!g.runId) return null;
  const runs = listRuns(), cur = runs.find((r) => r.id === g.runId);
  const prev = cur && runs.find((r) => r.job === cur.job && r.id !== cur.id && r.at < cur.at);
  if (!prev) return null;
  try { return { id: prev.id, ...compareRuns(g, readRun(prev.id).labelled, prev.at) }; } catch { return null; }
}

// A run's labelled group: a saved run by id, or the current analysis.
export function runGroup(runId?: string | null) {
  if (runId) return { ...readRun(String(runId)).labelled, runId: String(runId) };
  const g = (read<LabelledGroup[]>("labelled.json") || [])[0];
  if (!g) throw new Error("Analyze this niche first.");
  return g;
}

// The reviews behind a number on the results page: a theme, a request group, a "who" group, or switching.
export function evidence(kind: string, key: string, runId?: string | null) {
  const g = runId ? { ...readRun(runId).labelled, runId } : (read<LabelledGroup[]>("labelled.json") || [])[0];
  if (!g) return { reviews: [] };
  const ids = kind === "request" ? new Set(g.requests?.find((x) => x.label === key)?.ids ?? [])
    : kind === "who" ? new Set(g.who?.find((x) => x.label === key)?.ids ?? []) : null;
  const pick = g.reviews.filter((r) => kind === "theme" ? r.themes.includes(key) : kind === "switch" ? r.switch : kind === "app" ? r.appId === key : ids!.has(r.id));
  return {
    total: pick.length,
    reviews: pick.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 300)
      .map((r) => ({ rating: r.rating, appId: r.appId, date: r.date, source: r.source ?? "app_store", country: r.country ?? null, title: r.title, text: r.text, request: r.request ?? null, who: r.who ?? null })),
  };
}


/** Every change (POST /api/…): starts a job or changes a setting. Returns the HTTP status and JSON. */
export async function action(pathname: string, b: any): Promise<[number, unknown]> {
  const url = { pathname };
      const jobs: Record<string, [string, (log: Log) => Promise<unknown>]> = {
        "/api/collect": ["Collecting apps", async (log) => { await pipeline.collect(log); if (b.recent) await pipeline.recent({}, log); }],
        "/api/categories/add": ["Adding " + b.name, (log) => pipeline.addCategory(String(b.name), log)],
        "/api/search": [`Searching "${String(b.term || "").slice(0, 40)}"`, (log) => pipeline.searchTerm(String(b.term || ""), log)],
        "/api/ai": [b.recheck ? "Re-checking AI apps" : "Finding AI apps", (log) => pipeline.findAI(log, { recheck: !!b.recheck })],
        "/api/watch": ["Re-checking watched niches", (log) => watchCheck(log)],
        "/api/test/generate": ["Writing the test kit", async (log) => { await generateKit(String(b.job || ""), runGroup(b.runId), read<App[]>("apps.json") || [], log); }],
        "/api/grossing": ["Checking top-grossing charts", (log) => pipeline.grossing(log)],
        "/api/recent": ["Checking recent reviews", (log) => pipeline.recent(Array.isArray(b.ids) ? { force: true, ids: b.ids.map(String) } : { force: !!b.force }, log)],
        "/api/classify": ["Sorting apps into jobs", (log) => pipeline.classifyTop(b, log)],
        "/api/analyze": ["Analyzing reviews", (log) => pipeline.analyze(b, log)],
        "/api/runs/open": ["Opening a past run", async (log) => { const m = openRun(String(b.id || "")); pipeline.report(log); log(`opened ${m.job} (${m.at.slice(0, 10)})`); }],
        "/api/label": ["Labelling niches", (log) => labelApps(log)],
        "/api/market": [`Filling the "${String(b.job || "").slice(0, 40)}" market`, (log) => fillMarket(String(b.job || ""), log)],
        "/api/market/all": ["Filling markets", async (log) => {
          const jobs: string[] = Array.isArray(b.jobs) ? b.jobs.map(String) : [];
          for (const [i, j] of jobs.entries()) { log(`— ${i + 1}/${jobs.length}: ${j}`); await fillMarket(j, log); }
        }],
      };
      if (url.pathname === "/api/test/save") {
        try { const k = updateKit(String(b.job || ""), b.patch || {}); return [200, { ...k, verdict: verdict(k) }]; }
        catch (e) { return [400, { error: (e as Error).message }]; }
      }
      if (url.pathname === "/api/watch/toggle") return [200, toggleWatch(String(b.job || ""))];
      if (url.pathname === "/api/country") {
        if (job().running) return [409, { error: "Wait for the current job to finish." }];
        setCountry(String(b.country || "").toLowerCase());
        return [200, { country: getCountry() }];
      }
      if (url.pathname === "/api/llm") {
        const id = String(b.provider) as llm.ProviderId;
        if (!llm.PROVIDERS.some((p) => p.id === id)) return [400, { error: "unknown provider" }];
        if (typeof b.key === "string") llm.setSessionKey(id, b.key);
        llm.choose(id, String(b.model || ""));
        return [200, llm.status()];
      }
      if (url.pathname === "/api/llm/test") {
        try { const r = await llm.ask("Reply with OK.", "ping", { maxTokens: 16 }); return [200, { ok: true, reply: r.text.slice(0, 40) }]; }
        catch (e) { return [200, { ok: false, error: (e as Error).message }]; }
      }
      if (url.pathname === "/api/stop") { if (job().running) { stopFlag.requested = true; job().log.push("Stopping after the current step…"); } return [200, { stopping: job().running }]; }
      if (url.pathname === "/api/categories/remove") return [200, { categories: pipeline.removeCategory(String(b.name)) }];
      const j = jobs[url.pathname];
      if (j) return [start(j[0], j[1]) ? 202 : 409, { running: job().running }];
      return [404, { error: "not found" }];
}

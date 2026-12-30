// Local UI: npm run ui → http://localhost:4321
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as pipeline from "./pipeline.ts";
import { countThemes, extras, detail, compareRuns } from "./report.ts";
import { hasRecent, starShare } from "./score.ts";
import { fillMarket, loadMarkets, marketStats, isBig } from "./market.ts";
import { labelApps, needsLabel } from "./niches.ts";
import { listRuns, openRun, migrateCurrent, readRun } from "./runs.ts";
import { growth } from "./history.ts";
import { loadWatch, toggleWatch, watchCheck } from "./watch.ts";
import { renderBrief } from "./brief.ts";
import { generateKit, updateKit, loadTests, landingPage, verdict } from "./tests.ts";
migrateCurrent();
import { ALL_CATEGORIES, MIN_RATINGS, MAX_STARS, MIN_LOW_SHARE, SIGNAL, CLASSIFY_TOP, ANALYZE_MAX, RECENT_MIN_RATINGS } from "./config.ts";
import * as llm from "./llm.ts";
import type { App, LabelledGroup, Log } from "./types.ts";
import { stopFlag, StopError, dataDir, getCountry, setCountry } from "./util.ts";

const PORT = Number(process.env.PORT || 4321);
const here = path.dirname(fileURLToPath(import.meta.url));
const read = <T>(f: string): T | null => (fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as T) : null);

// One background job at a time; the page polls /api/job for its log.
let job = { running: false, name: "", log: [] as string[], error: null as string | null, stopped: false };
function start(name: string, fn: (log: Log) => Promise<unknown>): boolean {
  if (job.running) return false;
  job = { running: true, name, log: [], error: null, stopped: false };
  stopFlag.requested = false;
  const log: Log = (m) => { job.log.push(String(m)); console.log("  " + m); };
  fn(log)
    .catch((e: Error) => {
      if (e instanceof StopError) { job.stopped = true; log("Stopped."); }
      else { job.error = e.message; log("Error: " + e.message); }
    })
    .finally(() => { job.running = false; });
  return true;
}

// Review dates, compact: each checked review as age in days × 10 + stars (e.g. 452 = 45 days ago, 2★).
// The page works out time windows, monthly rates, trends and spikes from these.
function byDate(a: App): { span?: [string, string]; rv?: number[] } {
  const d = hasRecent(a) ? a.recent!.dated : undefined;
  if (!d?.length) return {};
  const days = d.map(([t]) => t).sort();
  const now = Date.now();
  const rv = d.filter(([, s]) => s >= 1 && s <= 5).map(([t, s]) => Math.max(0, Math.floor((now - Date.parse(t + "T12:00:00Z")) / 864e5)) * 10 + s);
  return { span: [days[0], days.at(-1)!], rv };
}
const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 864e5)) : null);

function state() {
  const apps = read<App[]>(path.join(dataDir(), "apps.json")) || [];
  const labelled = read<LabelledGroup[]>(path.join(dataDir(), "labelled.json")) || [];
  const recentCount = apps.filter(hasRecent).length;
  const grow = growth();
  const watch = loadWatch();
  return {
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
    apps: apps.map((a) => ({ id: a.id, name: a.name, category: a.category, rating: a.rating, ratingCount: a.ratingCount,
      low: hasRecent(a) ? a.recent!.share : null, n: hasRecent(a) ? a.recent!.count : 0, hist: hasRecent(a) ? a.recent!.hist ?? null : null,
      ai: a.ai === "core", search: a.source === "search", job: a.job ?? null, kind: a.kind ?? null, dev: a.developer, big: isBig(a), ...byDate(a),
      upd: daysSince(a.lastUpdate), rel: daysSince(a.released), grow: grow.get(a.id)?.perMonth ?? null, gross: a.grossing ? a.grossing.rank : a.grossing === null ? 0 : null })),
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
    grossing: { at: (read<{ grossingAt?: string }>(path.join(dataDir(), "settings.json")) || {}).grossingAt ?? null, on: apps.filter((a) => a.grossing).length },
    markets: marketsState(apps),
    niches: { labelled: apps.filter((a) => a.job).length, missing: apps.filter(needsLabel).length },
    runs: listRuns(),
    results: labelled.map(resultView),
  };
}

// Everything the page shows for one analysis (the current one, or any saved run).
function resultView(g: LabelledGroup) {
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
function runGroup(runId?: string | null) {
  if (runId) return { ...readRun(String(runId)).labelled, runId: String(runId) };
  const g = (read<LabelledGroup[]>(path.join(dataDir(), "labelled.json")) || [])[0];
  if (!g) throw new Error("Analyze this niche first.");
  return g;
}

// The reviews behind a number on the results page: a theme, a request group, a "who" group, or switching.
function evidence(kind: string, key: string, runId?: string | null) {
  const g = runId ? { ...readRun(runId).labelled, runId } : (read<LabelledGroup[]>(path.join(dataDir(), "labelled.json")) || [])[0];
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

// Filled markets, keyed by niche: members = every app labelled with that niche + the market's search results.
function marketsState(apps: App[]) {
  const markets = loadMarkets();
  const byId = new Map(apps.map((a) => [a.id, a]));
  return Object.fromEntries(Object.entries(markets).map(([job, m]) => {
    const ids = new Set([...apps.filter((a) => a.job === job && a.kind === "product").map((a) => a.id), ...m.ids]);
    const members = [...ids].map((id) => byId.get(id)).filter((a): a is App => !!a);
    return [job, { at: m.filledAt, ids: [...ids], stats: marketStats(members, [1, 2]) }];
  }));
}

const body = (req: http.IncomingMessage) =>
  new Promise<any>((res) => {
    let d = "";
    req.on("data", (c) => (d += c));
    req.on("end", () => { try { res(JSON.parse(d || "{}")); } catch { res({}); } });
  });
const send = (res: http.ServerResponse, code: number, data: unknown, type = "application/json") => {
  res.writeHead(code, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(data) : String(data));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://x");
  try {
    if (req.method === "GET" && url.pathname === "/") return send(res, 200, fs.readFileSync(path.join(here, "ui.html"), "utf8"), "text/html; charset=utf-8");
    if (req.method === "GET" && url.pathname === "/api/state") return send(res, 200, state());
    if (req.method === "GET" && url.pathname === "/api/job") return send(res, 200, job);
    if (req.method === "GET" && url.pathname === "/api/evidence") {
      try { return send(res, 200, evidence(url.searchParams.get("kind") || "", url.searchParams.get("key") || "", url.searchParams.get("run"))); }
      catch (e) { return send(res, 404, { error: (e as Error).message }); }
    }
    // Any saved run, for a niche page (doesn't change the current analysis).
    if (req.method === "GET" && url.pathname === "/api/run") {
      try { const id = url.searchParams.get("id") || ""; return send(res, 200, resultView({ ...readRun(id).labelled, runId: id })); }
      catch (e) { return send(res, 404, { error: (e as Error).message }); }
    }
    // The test landing page (preview, or ?download=1 to save it).
    if (req.method === "GET" && url.pathname === "/test-page") {
      const kit = loadTests()[url.searchParams.get("job") || ""];
      if (!kit) return send(res, 404, "No test kit for this niche yet.", "text/plain; charset=utf-8");
      if (url.searchParams.get("download")) res.setHeader("content-disposition", `attachment; filename="${kit.job.replace(/[^\w]+/g, "-")}-landing.html"`);
      return send(res, 200, landingPage(kit), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/brief") {
      try { return send(res, 200, renderBrief(readRun(url.searchParams.get("run") || ""), read<App[]>(path.join(dataDir(), "apps.json")) || []), "text/html; charset=utf-8"); }
      catch (e) { return send(res, 404, (e as Error).message, "text/plain; charset=utf-8"); }
    }
    if (req.method === "GET" && url.pathname === "/report") {
      return send(res, 200, pipeline.report(() => {}), "text/html; charset=utf-8");
    }
    if (req.method === "POST") {
      const b = await body(req);
      const jobs: Record<string, [string, (log: Log) => Promise<unknown>]> = {
        "/api/collect": ["Collecting apps", async (log) => { await pipeline.collect(log); if (b.recent) await pipeline.recent({}, log); }],
        "/api/categories/add": ["Adding " + b.name, (log) => pipeline.addCategory(String(b.name), log)],
        "/api/search": [`Searching "${String(b.term || "").slice(0, 40)}"`, (log) => pipeline.searchTerm(String(b.term || ""), log)],
        "/api/ai": [b.recheck ? "Re-checking AI apps" : "Finding AI apps", (log) => pipeline.findAI(log, { recheck: !!b.recheck })],
        "/api/watch": ["Re-checking watched niches", (log) => watchCheck(log)],
        "/api/test/generate": ["Writing the test kit", async (log) => { await generateKit(String(b.job || ""), runGroup(b.runId), read<App[]>(path.join(dataDir(), "apps.json")) || [], log); }],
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
        try { const k = updateKit(String(b.job || ""), b.patch || {}); return send(res, 200, { ...k, verdict: verdict(k) }); }
        catch (e) { return send(res, 400, { error: (e as Error).message }); }
      }
      if (url.pathname === "/api/watch/toggle") return send(res, 200, toggleWatch(String(b.job || "")));
      if (url.pathname === "/api/country") {
        if (job.running) return send(res, 409, { error: "Wait for the current job to finish." });
        setCountry(String(b.country || "").toLowerCase());
        return send(res, 200, { country: getCountry() });
      }
      if (url.pathname === "/api/llm") {
        const id = String(b.provider) as llm.ProviderId;
        if (!llm.PROVIDERS.some((p) => p.id === id)) return send(res, 400, { error: "unknown provider" });
        if (typeof b.key === "string") llm.setSessionKey(id, b.key);
        llm.choose(id, String(b.model || ""));
        return send(res, 200, llm.status());
      }
      if (url.pathname === "/api/llm/test") {
        try { const r = await llm.ask("Reply with OK.", "ping", { maxTokens: 16 }); return send(res, 200, { ok: true, reply: r.text.slice(0, 40) }); }
        catch (e) { return send(res, 200, { ok: false, error: (e as Error).message }); }
      }
      if (url.pathname === "/api/stop") { if (job.running) { stopFlag.requested = true; job.log.push("Stopping after the current step…"); } return send(res, 200, { stopping: job.running }); }
      if (url.pathname === "/api/categories/remove") return send(res, 200, { categories: pipeline.removeCategory(String(b.name)) });
      const j = jobs[url.pathname];
      if (j) return send(res, start(j[0], j[1]) ? 202 : 409, { running: job.running });
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 500, { error: (e as Error).message });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`\n  Starwedge → http://localhost:${PORT}\n  (Ctrl+C to stop)\n`));

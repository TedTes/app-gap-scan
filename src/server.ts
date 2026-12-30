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
import { appViews, marketsState } from "./view.ts";
import * as api from "./api.ts";
import { buildServer } from "./mcp.ts";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { generateKit, updateKit, loadTests, landingPage, verdict } from "./tests.ts";
import { ALL_CATEGORIES, MIN_RATINGS, MAX_STARS, MIN_LOW_SHARE, SIGNAL, CLASSIFY_TOP, ANALYZE_MAX, RECENT_MIN_RATINGS } from "./config.ts";
import * as llm from "./llm.ts";
import type { App, LabelledGroup, Log } from "./types.ts";
import { stopFlag, StopError, getCountry, setCountry, dkey } from "./util.ts";
import { store } from "./store.ts";

const PORT = Number(process.env.PORT || 4321);
const here = path.dirname(fileURLToPath(import.meta.url));
// PUBLIC=1: a read-only copy for anyone (hosted). Every change needs ADMIN_TOKEN as a Bearer token;
// without ADMIN_TOKEN set, nothing can change at all.
const PUBLIC = process.env.PUBLIC === "1" || process.env.PUBLIC === "true";
const ADMIN = process.env.ADMIN_TOKEN || "";
const isAdmin = (req: http.IncomingMessage) => !PUBLIC || (!!ADMIN && req.headers.authorization === `Bearer ${ADMIN}`);
// The page and engine: next to this file locally, under src/ when bundled for hosting.
const asset = (name: string) => {
  for (const p of [path.join(here, name), path.join(process.cwd(), "src", name)]) if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
  throw new Error(name + " not found");
};
// A small per-visitor limit for the hosted read API and MCP endpoint: 60 requests a minute.
const hits = new Map<string, { n: number; t: number }>();
function limited(req: http.IncomingMessage): boolean {
  if (!PUBLIC) return false;
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > 60000) { hits.set(ip, { n: 1, t: now }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > 60;
}
const read = <T>(name: string): T | null => store.get<T>(dkey(name)) ?? null;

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

function state() {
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
  const g = (read<LabelledGroup[]>("labelled.json") || [])[0];
  if (!g) throw new Error("Analyze this niche first.");
  return g;
}

// The reviews behind a number on the results page: a theme, a request group, a "who" group, or switching.
function evidence(kind: string, key: string, runId?: string | null) {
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

export async function handler(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url || "/", "http://x");
  try {
    await store.init();
    if (req.method === "GET" && url.pathname === "/") return send(res, 200, asset("ui.html"), "text/html; charset=utf-8");
    if (req.method === "GET" && url.pathname === "/engine.js") return send(res, 200, asset("engine.js"), "text/javascript; charset=utf-8");
    // Hosted: let the CDN keep the big state for a few minutes; data only changes with the nightly check.
    if (req.method === "GET" && url.pathname === "/api/state") { if (PUBLIC) res.setHeader("cache-control", "public, s-maxage=300, stale-while-revalidate=3600"); return send(res, 200, state()); }
    // MCP for agents: read-only tools over HTTP (stateless: one server per request).
    if (url.pathname === "/mcp") {
      if (limited(req)) return send(res, 429, { error: "Too many requests. Try again in a minute." });
      if (req.method !== "POST") return send(res, 405, { error: "Use POST (MCP Streamable HTTP)." });
      const server = buildServer({ local: false });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => { void transport.close(); void server.close(); });
      await server.connect(transport);
      return await transport.handleRequest(req, res, await body(req));
    }
    // Read API (the same queries as the MCP tools).
    if (req.method === "GET" && url.pathname.startsWith("/api/v1/")) {
      if (limited(req)) return send(res, 429, { error: "Too many requests. Try again in a minute." });
      if (PUBLIC) res.setHeader("cache-control", "public, s-maxage=300, stale-while-revalidate=3600");
      const q = url.searchParams, list = (k: string) => q.get(k)?.split(",").map((x) => x.trim()).filter(Boolean);
      const num = (k: string) => (q.get(k) == null || q.get(k) === "" ? undefined : Number(q.get(k)));
      const f = { categories: list("categories"), minRatings: num("minRatings"), maxRatings: num("maxRatings"), minShare: num("minSharePct") == null ? undefined : num("minSharePct")! / 100, window: num("windowDays"), stars: list("stars")?.map(Number) };
      const p = url.pathname.slice(8);
      if (p === "status") return send(res, 200, api.status());
      if (p === "niches") return send(res, 200, api.niches({ ...f, limit: num("limit") }));
      if (p === "new") return send(res, 200, api.newApps({ limit: num("limit"), sort: (q.get("sort") || undefined) as any, stars: f.stars }));
      if (p === "neglected") return send(res, 200, api.neglectedApps({ limit: num("limit"), sort: (q.get("sort") || undefined) as any, stars: f.stars }));
      if (p === "niche") return send(res, 200, api.nicheOverview(q.get("name") || "", f));
      if (p === "analysis") return send(res, 200, api.analysis(q.get("niche") || "", q.get("run") || undefined));
      if (p === "reviews") return send(res, 200, await api.reviews({ appId: q.get("appId") || undefined, niche: q.get("niche") || undefined, stars: f.stars, days: num("days"), contains: q.get("contains") || undefined, limit: num("limit") }));
      return send(res, 404, { error: "Unknown endpoint. Try /api/v1/status, niches, new, neglected, niche?name=, analysis?niche=, reviews?niche=" });
    }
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
      try { return send(res, 200, renderBrief(readRun(url.searchParams.get("run") || ""), read<App[]>("apps.json") || []), "text/html; charset=utf-8"); }
      catch (e) { return send(res, 404, (e as Error).message, "text/plain; charset=utf-8"); }
    }
    if (req.method === "GET" && url.pathname === "/report") {
      return send(res, 200, pipeline.report(() => {}), "text/html; charset=utf-8");
    }
    if (req.method === "POST") {
      if (!isAdmin(req)) return send(res, 403, { error: "This is a read-only copy." });
      const b = await body(req);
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
    if (!res.headersSent) send(res, 500, { error: (e as Error).message });
  }
}

// Run as a local server (npm run ui) or on a VPS; hosted on Vercel, api/index imports handler instead.
if (!process.env.VERCEL && !process.env.STARWEDGE_NO_LISTEN) {
  await store.init();
  if (!PUBLIC) migrateCurrent();
  const host = process.env.HOST || "127.0.0.1";
  http.createServer(handler).listen(PORT, host, () => console.log(`\n  Starwedge → http://localhost:${PORT}${PUBLIC ? " (read-only)" : ""}\n  (Ctrl+C to stop)\n`));
  // Keep the database up to date when stopping.
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { void store.flush().finally(() => process.exit(0)); });
}

// Local UI: npm run ui → http://localhost:4321
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as pipeline from "./pipeline.ts";
import { countThemes } from "./report.ts";
import { hasRecent, starShare } from "./score.ts";
import { fillMarket, loadMarkets, marketStats, isBig } from "./market.ts";
import { ALL_CATEGORIES, MIN_RATINGS, MAX_STARS, MIN_LOW_SHARE, SIGNAL, CLASSIFY_TOP, ANALYZE_MAX, RECENT_MIN_RATINGS } from "./config.ts";
import * as llm from "./llm.ts";
import type { App, ClassifiedApp, JobGroup, LabelledGroup, Log } from "./types.ts";
import { stopFlag, StopError } from "./util.ts";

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

function state() {
  const apps = read<App[]>("data/apps.json") || [];
  const labelled = read<LabelledGroup[]>("data/labelled.json") || [];
  const recentCount = apps.filter(hasRecent).length;
  return {
    defaults: {
      minRatings: MIN_RATINGS, maxStars: MAX_STARS, minLowShare: MIN_LOW_SHARE, limit: CLASSIFY_TOP, analyzeMax: ANALYZE_MAX,
      signal: recentCount ? SIGNAL : "stars",
    },
    categories: pipeline.getCategories(),
    allCategories: Object.keys(ALL_CATEGORIES),
    llm: llm.status(),
    groupsMeta: read<{ filter: unknown; at: string }>("data/groups_meta.json"),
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
      ai: a.ai === "core", search: a.source === "search" })),
    groups: groupsState(apps),
    companions: (read<ClassifiedApp[]>("data/classified.json") || []).filter((a) => a.kind === "companion").map((a) => a.name),
    results: labelled.map((g) => ({
      job: g.category, stars: g.stars ?? [1, 2], mood: g.mood ?? "unhappy",
      reviews: g.reviews.length,
      apps: new Set(g.reviews.map((r) => r.appId)).size,
      themes: countThemes(g),
    })),
  };
}

// Each group with its members: its own apps plus its filled market, using fresh data from apps.json.
function groupsState(apps: App[]) {
  const groups = read<JobGroup[]>("data/groups.json") || [];
  const markets = loadMarkets();
  const meta = read<{ filter?: { stars?: number[] } }>("data/groups_meta.json");
  const stars = meta?.filter?.stars?.length ? meta.filter.stars : [1, 2];
  const byId = new Map(apps.map((a) => [a.id, a]));
  const out = groups.map((g) => {
    const own = new Set(g.apps.map((a) => a.id));
    const m = markets[g.job];
    const members = [...new Set([...g.apps.map((a) => a.id), ...(m?.ids || [])])].map((id) => byId.get(id)).filter((a): a is App => !!a);
    const list = members.map((a) => {
      const s = starShare(a, stars);
      return { id: a.id, name: a.name, developer: a.developer, rating: a.rating, ratingCount: a.ratingCount, gapScore: Math.round(a.ratingCount * (s ?? 0)),
        low: hasRecent(a) ? a.recent!.share : null, n: hasRecent(a) ? a.recent!.count : 0, hist: hasRecent(a) ? a.recent!.hist ?? null : null,
        own: own.has(a.id), big: isBig(a) };
    }).sort((a, b) => b.gapScore - a.gapScore);
    return { job: g.job, gapScore: g.gapScore, apps: list, filled: m ? { at: m.filledAt, searched: m.searched, kept: m.kept } : null,
      market: m ? marketStats(members, stars) : null };
  });
  // Filled markets first, by opportunity; the rest keep their order.
  return out.sort((a, b) => (b.market?.opportunity ?? -1) - (a.market?.opportunity ?? -1));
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
    if (req.method === "GET" && url.pathname === "/report") {
      if (!fs.existsSync("report.html")) pipeline.report(() => {});
      return send(res, 200, fs.readFileSync("report.html", "utf8"), "text/html; charset=utf-8");
    }
    if (req.method === "POST") {
      const b = await body(req);
      const jobs: Record<string, [string, (log: Log) => Promise<unknown>]> = {
        "/api/collect": ["Collecting apps", (log) => pipeline.collect(log)],
        "/api/categories/add": ["Adding " + b.name, (log) => pipeline.addCategory(String(b.name), log)],
        "/api/search": [`Searching "${String(b.term || "").slice(0, 40)}"`, (log) => pipeline.searchTerm(String(b.term || ""), log)],
        "/api/ai": [b.recheck ? "Re-checking AI apps" : "Finding AI apps", (log) => pipeline.findAI(log, { recheck: !!b.recheck })],
        "/api/recent": ["Checking recent reviews", (log) => pipeline.recent({ force: !!b.force }, log)],
        "/api/classify": ["Sorting apps into jobs", (log) => pipeline.classifyTop(b, log)],
        "/api/analyze": ["Analyzing reviews", (log) => pipeline.analyze(b, log)],
        "/api/market": [`Filling the "${String(b.job || "").slice(0, 40)}" market`, (log) => fillMarket(String(b.job || ""), log)],
        "/api/market/all": ["Filling markets", async (log) => {
          const jobs: string[] = Array.isArray(b.jobs) ? b.jobs.map(String) : [];
          for (const [i, j] of jobs.entries()) { log(`— ${i + 1}/${jobs.length}: ${j}`); await fillMarket(j, log); }
        }],
      };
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
}).listen(PORT, "127.0.0.1", () => console.log(`\n  App gap scan UI → http://localhost:${PORT}\n  (Ctrl+C to stop)\n`));

// Local UI: npm run ui → http://localhost:4321
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as pipeline from "./pipeline.js";
import { countThemes } from "./report.js";
import { CATEGORIES, MIN_RATINGS, MAX_STARS, CLASSIFY_TOP, ANALYZE_MAX, MODEL } from "./config.js";

const PORT = Number(process.env.PORT || 4321);
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);

// One background job at a time; the page polls /api/job for its log.
let job = { running: false, name: null, log: [], error: null };
function start(name, fn) {
  if (job.running) return false;
  job = { running: true, name, log: [], error: null };
  const log = (m) => { job.log.push(String(m)); console.log("  " + m); };
  fn(log).catch((e) => { job.error = e.message; log("Error: " + e.message); }).finally(() => { job.running = false; });
  return true;
}

function state() {
  const apps = read("data/apps.json") || [];
  const labelled = read("data/labelled.json") || [];
  return {
    defaults: { minRatings: MIN_RATINGS, maxStars: MAX_STARS, limit: CLASSIFY_TOP, analyzeMax: ANALYZE_MAX, categories: Object.keys(CATEGORIES), model: MODEL },
    hasKey: !!process.env.ANTHROPIC_API_KEY,
    apps: apps.map(({ id, name, category, rating, ratingCount, price }) => ({ id, name, category, rating, ratingCount, price })),
    groups: (read("data/groups.json") || []).map((g) => ({ ...g, apps: g.apps.map(({ id, name, rating, ratingCount, gapScore, price }) => ({ id, name, rating, ratingCount, gapScore, price })) })),
    companions: (read("data/classified.json") || []).filter((a) => a.kind === "companion").map(({ name, job }) => ({ name, job })),
    results: labelled.map((c) => ({
      job: c.category,
      reviews: c.reviews.length,
      apps: [...new Set(c.reviews.map((r) => r.appId))].length,
      themes: countThemes(c).map(({ label, reviews, lowStar, apps, example }) => ({ label, reviews, lowStar, apps, example })),
    })),
  };
}

const body = (req) => new Promise((res) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => { try { res(JSON.parse(d || "{}")); } catch { res({}); } }); });
const send = (res, code, data, type = "application/json") => { res.writeHead(code, { "content-type": type }); res.end(type === "application/json" ? JSON.stringify(data) : data); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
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
      const jobs = {
        "/api/collect": ["Collecting apps", (log) => pipeline.collect(log)],
        "/api/classify": ["Sorting apps into jobs", (log) => pipeline.classifyTop(b, log)],
        "/api/analyze": ["Analyzing reviews", (log) => pipeline.analyze(b, log)],
      };
      const j = jobs[url.pathname];
      if (j) return send(res, start(j[0], j[1]) ? 202 : 409, { started: !job.error, running: job.running });
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`\n  App gap scan UI → http://localhost:${PORT}\n  (Ctrl+C to stop)\n`));

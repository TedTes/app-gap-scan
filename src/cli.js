import { CHART_FEEDS, CATEGORIES, MODEL } from "./config.js";
import * as apple from "./apple.js";
import * as pipeline from "./pipeline.js";
import { ask } from "./claude.js";
import { getJSON, sleep } from "./util.js";

const log = (m) => console.log("  " + m);
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");

const steps = {
  // Check every endpoint before a long run.
  async doctor() {
    const g = Object.values(CATEGORIES)[0];
    const checks = [
      ["Charts feed (by category)", apple.chartUrl(CHART_FEEDS[0], g, 2), (j) => !!j?.feed?.entry],
      ["Charts fallback (overall)", apple.fallbackUrl("top-free"), (j) => !!j?.feed?.results],
      ["Lookup API", apple.lookupUrl(["284882215"]), (j) => j?.resultCount > 0],
      ["Reviews feed", apple.reviewsUrl("284882215", 1), (j) => apple.parseReviews(j).length > 0],
    ];
    for (const [name, url, valid] of checks) {
      const r = await getJSON(url, { tries: 1 });
      console.log(`${r.ok && valid(r.json) ? "OK  " : "FAIL"} ${name}${r.ok ? "" : ` (HTTP ${r.status})`}`);
      await sleep(400);
    }
    if (!process.env.ANTHROPIC_API_KEY) return console.log("FAIL Claude API (ANTHROPIC_API_KEY not set)");
    try { await ask("Reply with OK.", "ping", { maxTokens: 5 }); console.log(`OK   Claude API (${MODEL})`); }
    catch (e) { console.log(`FAIL Claude API: ${e.message}`); }
  },

  collect: () => pipeline.collect(log),

  async score() {
    const ranked = pipeline.score({}, log);
    console.table(ranked.slice(0, 15).map((a) => ({ app: a.name, category: a.category, ratings: a.ratingCount, stars: a.rating.toFixed(1), gapScore: a.gapScore })));
  },

  async classify() {
    const { groups } = await pipeline.classifyTop({}, log);
    console.table(groups.slice(0, 15).map((g) => ({ job: g.job, apps: g.apps.length, gapScore: g.gapScore, examples: g.apps.slice(0, 3).map((a) => a.name).join(", ") })));
    console.log('\n  Next: npm run analyze  (top job)  or  npm run analyze -- --job="ai chat assistant"');
  },

  analyze: () => pipeline.analyze({ job: arg("job") }, log),
  report: () => pipeline.report(log),

  async all() {
    for (const s of ["collect", "score", "classify", "analyze"]) {
      console.log(`\n== ${s} ==`);
      await steps[s]();
    }
  },
};

const name = process.argv[2];
if (!steps[name]) {
  console.log(`Usage: npm run <step>\nSteps: ${Object.keys(steps).join(", ")}, ui`);
  process.exit(1);
}
steps[name]().catch((e) => { console.error(`\nError: ${e.message}`); process.exit(1); });

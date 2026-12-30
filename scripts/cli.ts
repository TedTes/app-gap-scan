import { CHART_FEEDS, ALL_CATEGORIES } from "../lib/config.ts";
import * as apple from "../lib/apple.ts";
import * as pipeline from "../lib/pipeline.ts";
import { watchCheck } from "../lib/watch.ts";
import { ask, current, isReady } from "../lib/llm.ts";
import { getJSON, sleep } from "../lib/util.ts";
import { store } from "../lib/store.ts";

const log = (m: string) => console.log("  " + m);
const starsArg = () => arg("stars")?.split(",").map(Number).filter((n) => n >= 1 && n <= 5);
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");

const steps: Record<string, () => Promise<unknown>> = {
  // Check every endpoint before a long run.
  async doctor() {
    const g = ALL_CATEGORIES.Productivity;
    const checks: [string, string, (j: any) => boolean][] = [
      ["Charts feed (by category)", apple.chartUrl(CHART_FEEDS[0], g, 2), (j) => !!j?.feed?.entry],
      ["Charts fallback (overall)", apple.fallbackUrl("top-free"), (j) => !!j?.feed?.results],
      ["Lookup API", apple.lookupUrl(["284882215"]), (j) => j?.resultCount > 0],
      ["Reviews feed", apple.reviewsUrl("284882215", 1), (j) => apple.parseReviews(j).length > 0],
      ["Search API", apple.searchUrl("ai notes", 3), (j) => j?.resultCount > 0],
      ["Top-grossing feed", apple.chartUrl("topgrossingapplications", g, 2), (j) => !!j?.feed?.entry],
    ];
    for (const [name, url, valid] of checks) {
      const r = await getJSON(url, { tries: 1 });
      console.log(`${r.ok && valid(r.json) ? "OK  " : "FAIL"} ${name}${r.ok ? "" : ` (HTTP ${r.status})`}`);
      await sleep(400);
    }
    const { provider, model } = current();
    if (!isReady()) return console.log(`FAIL LLM: ${provider.label} needs ${provider.keyEnv ?? "a model"}${model ? "" : " and a model (" + provider.modelEnv + ")"}`);
    try { await ask("Reply with OK.", "ping", { maxTokens: 16 }); console.log(`OK   LLM (${provider.label} · ${model})`); }
    catch (e) { console.log(`FAIL LLM (${provider.label} · ${model}): ${(e as Error).message}`); }
  },

  collect: () => pipeline.collect(log),
  async categories() {
    const add = arg("add"), remove = arg("remove");
    if (add) await pipeline.addCategory(add, log);
    if (remove) pipeline.removeCategory(remove);
    console.log(`  Active: ${pipeline.getCategories().join(", ")}`);
    console.log(`  Available: ${Object.keys(ALL_CATEGORIES).filter((c) => !pipeline.getCategories().includes(c)).join(", ")}`);
  },
  ai: () => pipeline.findAI(log, { recheck: process.argv.includes("--recheck") }),
  recent: () => pipeline.recent({ force: process.argv.includes("--force") }, log),
  grossing: () => pipeline.grossing(log),
  watch: () => watchCheck(log),

  async score() {
    const ranked = pipeline.score({ aiOnly: process.argv.includes("--ai"), stars: starsArg() }, log);
    console.table(ranked.slice(0, 15).map((a) => ({
      app: a.name, category: a.category, ratings: a.ratingCount, stars: a.rating.toFixed(1),
      recent: a.recent ? Math.round(a.recent.share * 100) + "% 1–2★" : "–", score: a.gapScore,
    })));
  },

  async classify() {
    const { groups } = await pipeline.classifyTop({ aiOnly: process.argv.includes("--ai"), stars: starsArg() }, log);
    console.table(groups.slice(0, 15).map((g) => ({ job: g.job, apps: g.apps.length, gapScore: g.gapScore, examples: g.apps.slice(0, 3).map((a) => a.name).join(", ") })));
    console.log('\n  Next: npm run analyze  (top job)  or  npm run analyze -- --job="ai chat assistant"');
  },

  analyze: () => pipeline.analyze({ job: arg("job"), stars: starsArg() }, log),
  report: async () => pipeline.report(log),

  async all() {
    for (const s of ["collect", "recent", "score", "classify", "analyze"]) {
      console.log(`\n== ${s} ==`);
      await steps[s]();
    }
  },
};

const name = process.argv[2];
if (!name || !steps[name]) {
  console.log(`Usage: npm run <step>\nSteps: ${Object.keys(steps).join(", ")}, ui`);
  process.exit(1);
}
store.init().then(() => steps[name]()).then(() => store.flush()).catch(async (e) => { await store.flush().catch(() => {}); console.error(`\nError: ${e.message}`); process.exit(1); });

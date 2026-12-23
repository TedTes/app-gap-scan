import fs from "node:fs";
import { CATEGORIES, CHART_FEEDS, TOP_CANDIDATES, REVIEW_PAGES, DELAY_MS, MODEL } from "./config.js";
import * as apple from "./apple.js";
import { rank } from "./score.js";
import { labelCategory } from "./label.js";
import { renderHTML } from "./report.js";
import { ask } from "./claude.js";
import { save, load, sleep, getJSON } from "./util.js";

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

  // 1 + 2. Which apps, and their public details.
  async collect() {
    const byId = new Map();
    let chartsWorked = false;
    for (const [category, genreId] of Object.entries(CATEGORIES)) {
      for (const feed of CHART_FEEDS) {
        const r = await apple.chartIds(feed, genreId);
        console.log(`  ${category} / ${feed}: ${r.ok ? r.ids.length + " apps" : "failed (HTTP " + r.status + ")"}`);
        if (r.ok && r.ids.length) chartsWorked = true;
        r.ids.forEach((id) => byId.has(id) || byId.set(id, category));
        await sleep(DELAY_MS);
      }
    }
    if (!chartsWorked) {
      console.log("  Category charts unavailable. Using overall charts and filtering by genre.");
      (await apple.fallbackIds()).forEach((id) => byId.set(String(id), null));
    }
    const details = await apple.lookup([...byId.keys()]);
    const genreToCat = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [String(v), k]));
    const apps = details
      .map((a) => ({ ...a, category: byId.get(a.id) || a.genreIds.map((g) => genreToCat[g]).find(Boolean) || null }))
      .filter((a) => a.category);
    console.log(`  ${apps.length} apps with details`);
    save("apps.json", apps);
  },

  // 3. Rank with plain code.
  async score() {
    const ranked = rank(load("apps.json"));
    const candidates = ranked.filter((a) => a.score > 0).slice(0, TOP_CANDIDATES);
    console.table(candidates.map((c) => ({ app: c.name, category: c.category, ratings: c.ratingCount, stars: c.rating.toFixed(1), score: c.score })));
    save("ranked.json", ranked);
    save("candidates.json", candidates);
  },

  // 4. Reviews for candidates only.
  async reviews() {
    const candidates = load("candidates.json");
    for (const c of candidates) {
      c.reviews = await apple.reviews(c.id, REVIEW_PAGES);
      console.log(`  ${c.name}: ${c.reviews.length} reviews`);
    }
    save("candidates_reviews.json", candidates);
  },

  // 5. Claude labels reviews, one consistent theme list per category.
  async label() {
    const candidates = load("candidates_reviews.json").filter((c) => c.reviews?.length);
    const groups = {};
    candidates.forEach((c) => (groups[c.category] ||= []).push(c));
    const out = [];
    const tokens = { input: 0, output: 0 };
    for (const [category, apps] of Object.entries(groups)) {
      const res = await labelCategory(category, apps);
      tokens.input += res.tokens.input; tokens.output += res.tokens.output;
      out.push(res);
    }
    console.log(`  tokens used: ${tokens.input.toLocaleString()} in, ${tokens.output.toLocaleString()} out`);
    save("labelled.json", out);
  },

  // 6 + 7. Count in code, render the page.
  async report() {
    const html = renderHTML({
      apps: load("apps.json"),
      candidates: load("candidates.json"),
      labelled: fs.existsSync("data/labelled.json") ? load("labelled.json") : [],
      generated: new Date().toISOString().slice(0, 10),
    });
    fs.writeFileSync("report.html", html);
    console.log("  wrote report.html. Open it in your browser.");
  },

  async all() {
    for (const s of ["collect", "score", "reviews", "label", "report"]) {
      console.log(`\n== ${s} ==`);
      await steps[s]();
    }
  },
};

const name = process.argv[2];
if (!steps[name]) {
  console.log(`Usage: npm run <step>\nSteps: ${Object.keys(steps).join(", ")}`);
  process.exit(1);
}
steps[name]().catch((e) => { console.error(`\nError: ${e.message}`); process.exit(1); });

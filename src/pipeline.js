// The steps, shared by the terminal commands (cli.js) and the browser UI (server.js).
import fs from "node:fs";
import { CATEGORIES, CHART_FEEDS, CLASSIFY_TOP, REVIEW_PAGES, DELAY_MS, ANALYZE_MAX } from "./config.js";
import * as apple from "./apple.js";
import { filterRank, groupByJob } from "./score.js";
import { classify } from "./classify.js";
import { labelCategory } from "./label.js";
import { renderHTML } from "./report.js";
import { save, load, sleep } from "./util.js";

const has = (name) => fs.existsSync(`data/${name}`);

// 1 + 2. Which apps, and their public details. Free, no Claude.
export async function collect(log = console.log) {
  const byId = new Map();
  let chartsWorked = false;
  for (const [category, genreId] of Object.entries(CATEGORIES)) {
    for (const feed of CHART_FEEDS) {
      const r = await apple.chartIds(feed, genreId);
      log(`${category} / ${feed}: ${r.ok ? r.ids.length + " apps" : "failed (HTTP " + r.status + ")"}`);
      if (r.ok && r.ids.length) chartsWorked = true;
      r.ids.forEach((id) => byId.has(id) || byId.set(id, category));
      await sleep(DELAY_MS);
    }
  }
  if (!chartsWorked) {
    log("Category charts unavailable. Using overall charts and filtering by genre.");
    (await apple.fallbackIds()).forEach((id) => byId.set(String(id), null));
  }
  const details = await apple.lookup([...byId.keys()]);
  const genreToCat = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [String(v), k]));
  const apps = details
    .map((a) => ({ ...a, category: byId.get(a.id) || a.genreIds.map((g) => genreToCat[g]).find(Boolean) || null }))
    .filter((a) => a.category);
  log(`${apps.length} apps with details`);
  save("apps.json", apps);
  return apps;
}

// 3. Filter + rank with plain code.
export function score(opts = {}, log = console.log) {
  const ranked = filterRank(load("apps.json"), opts);
  log(`${ranked.length} apps pass the filter`);
  save("ranked.json", ranked);
  return ranked;
}

// 4. Claude sorts the top apps: real product or companion app, and which job.
export async function classifyTop(opts = {}, log = console.log) {
  const ranked = opts.ranked || score(opts, log);
  const top = ranked.slice(0, opts.limit || CLASSIFY_TOP);
  log(`Asking Claude to classify ${top.length} apps…`);
  const { classified, usage } = await classify(top);
  const groups = groupByJob(classified);
  const companions = classified.filter((a) => a.kind === "companion").length;
  log(`${companions} companion apps removed · ${groups.length} jobs · tokens ${usage?.input_tokens || 0} in / ${usage?.output_tokens || 0} out`);
  save("classified.json", classified);
  save("groups.json", groups);
  return { classified, groups };
}

// 5 + 6. Reviews for the chosen apps, then Claude labels them with one shared theme list.
export async function analyze({ job, appIds } = {}, log = console.log) {
  const groups = load("groups.json");
  const group = job ? groups.find((g) => g.job === job) : groups[0];
  if (!group) throw new Error(`No job group "${job}". Run classify first.`);
  const apps = appIds?.length ? group.apps.filter((a) => appIds.includes(a.id)) : group.apps.slice(0, ANALYZE_MAX);
  if (!apps.length) throw new Error("No apps selected.");
  log(`Analyzing "${group.job}": ${apps.map((a) => a.name).join(", ")}`);
  for (const a of apps) {
    a.reviews = await apple.reviews(a.id, REVIEW_PAGES);
    log(`${a.name}: ${a.reviews.length} reviews`);
  }
  const withReviews = apps.filter((a) => a.reviews.length);
  if (!withReviews.length) throw new Error("None of the selected apps returned reviews.");
  save("candidates.json", withReviews.map(({ reviews, ...a }) => a));
  const result = await labelCategory(group.job, withReviews, log);
  log(`tokens used: ${result.tokens.input.toLocaleString()} in, ${result.tokens.output.toLocaleString()} out`);
  save("labelled.json", [result]);
  report(log);
  return result;
}

// 7. Count in code, render the page.
export function report(log = console.log) {
  const html = renderHTML({
    apps: load("apps.json"),
    candidates: has("candidates.json") ? load("candidates.json") : [],
    labelled: has("labelled.json") ? load("labelled.json") : [],
    generated: new Date().toISOString().slice(0, 10),
  });
  fs.writeFileSync("report.html", html);
  log("wrote report.html");
  return html;
}

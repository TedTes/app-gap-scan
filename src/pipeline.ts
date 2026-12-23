// The steps, shared by the terminal commands (cli.ts) and the browser UI (server.ts).
import fs from "node:fs";
import { CATEGORIES, CHART_FEEDS, CLASSIFY_TOP, REVIEW_PAGES, DELAY_MS, ANALYZE_MAX, RECENT_MIN_RATINGS } from "./config.ts";
import * as apple from "./apple.ts";
import { filterRank, groupByJob } from "./score.ts";
import { classify } from "./classify.ts";
import { labelGroup } from "./label.ts";
import { renderHTML } from "./report.ts";
import { save, load, has, sleep } from "./util.ts";
import type { App, ClassifiedApp, FilterOptions, JobGroup, LabelledGroup, Log, RankedApp } from "./types.ts";

// 1. Which apps, and their public details. Free, no Claude.
export async function collect(log: Log = console.log): Promise<App[]> {
  const byId = new Map<string, string | null>();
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
    (await apple.fallbackIds()).forEach((id) => byId.set(id, null));
  }
  const details = await apple.lookup([...byId.keys()], log);
  const genreToCat = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [String(v), k]));
  const apps: App[] = details
    .map((a) => ({ ...a, category: byId.get(a.id) || a.genreIds.map((g) => genreToCat[g]).find(Boolean) || null }))
    .filter((a) => a.category);
  // Keep recent signals from an earlier run.
  if (has("apps.json")) {
    const old = new Map(load<App[]>("apps.json").map((a) => [a.id, a.recent]));
    for (const a of apps) if (old.get(a.id)) a.recent = old.get(a.id);
  }
  log(`${apps.length} apps with details`);
  save("apps.json", apps);
  return apps;
}

// 2. Recent dissatisfaction: share of 1–2★ in each app's latest ~50 reviews. Free, no Claude.
export async function recent({ force = false } = {}, log: Log = console.log): Promise<App[]> {
  const apps = load<App[]>("apps.json");
  const weekAgo = Date.now() - 7 * 864e5;
  const todo = apps.filter((a) => a.ratingCount >= RECENT_MIN_RATINGS && (force || !a.recent || new Date(a.recent.checkedAt).getTime() < weekAgo));
  log(`Checking recent reviews for ${todo.length} apps (${RECENT_MIN_RATINGS.toLocaleString()}+ ratings)…`);
  let done = 0;
  for (const a of todo) {
    const r = await apple.reviews(a.id, 1);
    const low = r.filter((x) => x.rating <= 2).length;
    a.recent = { count: r.length, low, share: r.length ? low / r.length : 0, checkedAt: new Date().toISOString() };
    if (++done % 25 === 0 || done === todo.length) {
      log(`checked ${done}/${todo.length}`);
      save("apps.json", apps); // resumable: progress survives a stop
    }
  }
  save("apps.json", apps);
  return apps;
}

// 3. Filter + rank with plain code.
export function score(opts: FilterOptions = {}, log: Log = console.log): RankedApp[] {
  const ranked = filterRank(load<App[]>("apps.json"), opts);
  log(`${ranked.length} apps pass the filter`);
  save("ranked.json", ranked);
  return ranked;
}

// 4. Claude sorts the top apps: real product or companion app, and which job.
export async function classifyTop(opts: FilterOptions = {}, log: Log = console.log) {
  const top = score(opts, log).slice(0, opts.limit || CLASSIFY_TOP);
  if (!top.length) throw new Error("No apps pass the filter. Loosen it first.");
  log(`Asking Claude to classify ${top.length} apps…`);
  const { classified, usage } = await classify(top);
  const groups = groupByJob(classified);
  const companions = classified.filter((a) => a.kind === "companion").length;
  log(`${companions} companion apps removed · ${groups.length} jobs · tokens ${usage?.input_tokens ?? 0} in / ${usage?.output_tokens ?? 0} out`);
  save("classified.json", classified);
  save("groups.json", groups);
  return { classified, groups };
}

// 5. Reviews for the chosen apps; Claude labels them with one shared problem list; code counts.
export async function analyze({ job, appIds }: { job?: string; appIds?: string[] } = {}, log: Log = console.log) {
  const groups = load<JobGroup[]>("groups.json");
  const group = job ? groups.find((g) => g.job === job) : groups[0];
  if (!group) throw new Error(`No job group "${job}". Run classify first.`);
  const chosen: ClassifiedApp[] = appIds?.length ? group.apps.filter((a) => appIds.includes(a.id)) : group.apps.slice(0, ANALYZE_MAX);
  if (!chosen.length) throw new Error("No apps selected.");
  log(`Analyzing "${group.job}": ${chosen.map((a) => a.name).join(", ")}`);
  const withReviews = [];
  for (const a of chosen) {
    const reviews = await apple.reviews(a.id, REVIEW_PAGES);
    log(`${a.name}: ${reviews.length} reviews`);
    if (reviews.length) withReviews.push({ ...a, reviews });
  }
  if (!withReviews.length) throw new Error("None of the selected apps returned reviews.");
  save("candidates.json", withReviews.map(({ reviews, ...a }) => a));
  const result = await labelGroup(group.job, withReviews, log);
  log(`tokens used: ${result.tokens.input.toLocaleString()} in, ${result.tokens.output.toLocaleString()} out`);
  save("labelled.json", [result]);
  report(log);
  return result;
}

// 6. Count in code, render the page.
export function report(log: Log = console.log): string {
  const html = renderHTML({
    apps: load<App[]>("apps.json"),
    candidates: has("candidates.json") ? load("candidates.json") : [],
    labelled: has("labelled.json") ? load<LabelledGroup[]>("labelled.json") : [],
    generated: new Date().toISOString().slice(0, 10),
  });
  fs.writeFileSync("report.html", html);
  log("wrote report.html");
  return html;
}

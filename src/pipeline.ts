// The steps, shared by the terminal commands (cli.ts) and the browser UI (server.ts).
import fs from "node:fs";
import { ALL_CATEGORIES, DEFAULT_CATEGORIES, AI_CATEGORIES, AI_SEARCH_TERMS, SEARCH_DELAY_MS, CHART_FEEDS, GROSSING_LIMIT, CLASSIFY_TOP, REVIEW_PAGES, DELAY_MS, ANALYZE_MAX, RECENT_MIN_RATINGS, RECENT_DEEP_DAYS, RECENT_MAX_PAGES } from "./config.ts";
import * as apple from "./apple.ts";
import { filterRank, groupByJob } from "./score.ts";
import { classify } from "./classify.ts";
import { labelGroup } from "./label.ts";
import { labelApps } from "./niches.ts";
import { saveRun } from "./runs.ts";
import { findPlayApp, playReviews } from "./play.ts";
import { snapshot } from "./history.ts";
import { countThemes } from "./report.ts";
import * as llm from "./llm.ts";
import { renderHTML } from "./report.ts";
import { save, load, has, sleep, checkStop, StopError, getCountry, dkey } from "./util.ts";
import { store } from "./store.ts";
import type { App, ClassifiedApp, FilterOptions, JobGroup, LabelledGroup, Log, RankedApp, Review } from "./types.ts";

// Your category list, saved in data/settings.json (defaults from config.ts).
export function getCategories(): string[] {
  const saved = has("settings.json") ? load<{ categories?: string[] }>("settings.json").categories : null;
  return (saved?.length ? saved : DEFAULT_CATEGORIES).filter((c) => c in ALL_CATEGORIES);
}
function setCategories(categories: string[]): void {
  save("settings.json", { ...(has("settings.json") ? load<object>("settings.json") : {}), categories });
}

// 1. Which apps, and their public details. Free, no Claude.
// With `only`, fetches just those categories and merges them into the existing data.
export async function collect(log: Log = console.log, only?: string[]): Promise<App[]> {
  const targets = only ?? getCategories();
  const byId = new Map<string, string | null>();
  let chartsWorked = false;
  for (const category of targets) {
    const genreId = ALL_CATEGORIES[category];
    if (!genreId) { log(`Unknown category: ${category}`); continue; }
    for (const feed of CHART_FEEDS) {
      checkStop();
      const r = await apple.chartIds(feed, genreId);
      log(`${category} / ${feed}: ${r.ok ? r.ids.length + " apps" : "failed (HTTP " + r.status + ")"}`);
      if (r.ok && r.ids.length) chartsWorked = true;
      r.ids.forEach((id) => byId.has(id) || byId.set(id, category));
      await sleep(DELAY_MS);
    }
  }
  if (!chartsWorked && !only) {
    log("Category charts unavailable. Using overall charts and filtering by genre.");
    (await apple.fallbackIds()).forEach((id) => byId.set(id, null));
  }
  const old = has("apps.json") ? load<App[]>("apps.json") : [];
  const oldById = new Map(old.map((a) => [a.id, a]));
  const details = await apple.lookup([...byId.keys()], log);
  const genreToCat = Object.fromEntries(Object.entries(ALL_CATEGORIES).map(([k, v]) => [String(v), k]));
  const fresh: App[] = details
    .map((a) => ({ ...a, category: byId.get(a.id) || a.genreIds.map((g) => genreToCat[g]).find(Boolean) || null }))
    .filter((a) => a.category)
    .map((a) => ({ ...a, source: "chart" as const, recent: oldById.get(a.id)?.recent, grossing: oldById.get(a.id)?.grossing })); // keep earlier signals
  // A partial collect keeps everything else; a full one replaces the list.
  const freshIds = new Set(fresh.map((a) => a.id));
  const apps = only ? [...old.filter((a) => !freshIds.has(a.id)), ...fresh] : fresh;
  log(`${fresh.length} apps with details${only ? ` · ${apps.length} in total` : ""}`);
  save("apps.json", apps);
  snapshot(apps);
  await grossing(log, targets);
  return load<App[]>("apps.json");
}

// Top-grossing: which apps are on Apple's top-grossing chart of their category (where money is
// already being spent). Free, one call per category.
export async function grossing(log: Log = console.log, only?: string[]): Promise<void> {
  const targets = only ?? getCategories();
  const apps = load<App[]>("apps.json");
  const byId = new Map(apps.map((a) => [a.id, a]));
  let done = 0;
  for (const category of targets) {
    const genreId = ALL_CATEGORIES[category];
    if (!genreId) continue;
    checkStop();
    const r = await apple.chartIds("topgrossingapplications", genreId, GROSSING_LIMIT);
    done++;
    if (!r.ok) { log(`${category} / top grossing: failed (HTTP ${r.status})`); continue; }
    // Clear this category's old ranks, then set the new ones.
    for (const a of apps) if (a.grossing?.category === category || (a.category === category && a.grossing === undefined)) a.grossing = null;
    r.ids.forEach((id, i) => { const a = byId.get(id); if (a && (!a.grossing || a.grossing.rank > i + 1)) a.grossing = { rank: i + 1, category }; });
    log(`${category} / top grossing: ${r.ids.length} apps, ${r.ids.filter((id) => byId.has(id)).length} in your data · checked ${done}/${targets.length}`);
    await sleep(DELAY_MS);
  }
  save("apps.json", apps);
  save("settings.json", { ...(has("settings.json") ? load<object>("settings.json") : {}), grossingAt: new Date().toISOString() });
}

// Add a category: fetch its apps, then check their recent reviews.
export async function addCategory(name: string, log: Log = console.log): Promise<void> {
  if (!(name in ALL_CATEGORIES)) throw new Error(`Unknown category: ${name}`);
  const cats = getCategories();
  if (!cats.includes(name)) setCategories([...cats, name]);
  await collect(log, [name]);
  if (load<App[]>("apps.json").some((a) => a.recent)) await recent({}, log); // only apps not checked yet
  log(`Added ${name}.`);
}

// Find AI apps: (1) charts of the categories where AI apps cluster, (2) tag every app from its
// name and description, (3) App Store searches for AI apps outside the charts, then (4) check
// recent reviews for the new ones. Free, no Claude. Your category chips are left unchanged.
export async function findAI(log: Log = console.log, { recheck = false } = {}): Promise<void> {
  const genreToCat = Object.fromEntries(Object.entries(ALL_CATEGORIES).map(([k, v]) => [String(v), k]));
  let apps = has("apps.json") ? load<App[]>("apps.json") : [];

  const missing = AI_CATEGORIES.filter((c) => !apps.some((a) => a.category === c));
  if (missing.length) { log(`Fetching charts for ${missing.join(", ")}…`); apps = await collect(log, missing); }

  const untagged = apps.filter((a) => a.ai === undefined);
  if (untagged.length) {
    log(`Reading descriptions of ${untagged.length} apps to tag AI apps…`);
    const fresh = new Map((await apple.lookup(untagged.map((a) => a.id), log)).map((d) => [d.id, d]));
    apps = apps.map((a) => { const d = fresh.get(a.id); return d ? { ...a, ...d, category: a.category, source: a.source ?? "chart", recent: a.recent } : a; });
    save("apps.json", apps);
  }

  const known = new Set(apps.map((a) => a.id));
  let added = 0;
  for (let i = 0; i < AI_SEARCH_TERMS.length; i++) {
    checkStop();
    const term = AI_SEARCH_TERMS[i];
    const r = await apple.search(term);
    const fresh: App[] = r.apps
      .filter((a) => !known.has(a.id) && a.ai === "core")
      .map((a): App => ({ ...a, category: a.genreIds.map((g) => genreToCat[g]).find(Boolean) || null, source: "search" }))
      .filter((a) => !!a.category);
    fresh.forEach((a) => known.add(a.id));
    apps.push(...fresh); added += fresh.length;
    save("apps.json", apps);
    log(`searched ${i + 1}/${AI_SEARCH_TERMS.length} · "${term}": ${r.ok ? `+${fresh.length} new` : `failed (HTTP ${r.status})`}`);
    await sleep(SEARCH_DELAY_MS);
  }
  const core = apps.filter((a) => a.ai === "core").length;
  log(`${core} AI apps in total (${added} found through search).`);
  // First run: only apps not checked yet. Re-check: refresh every AI app.
  await recent({ force: recheck, aiOnly: recheck }, log);
  log("AI apps ready.");
}

// Search the App Store for any term and add the apps that aren't in the data yet,
// then check their recent reviews. Free, no model.
export async function searchTerm(term: string, log: Log = console.log): Promise<void> {
  term = term.trim();
  if (!term) throw new Error("Type something to search for.");
  const genreToCat = Object.fromEntries(Object.entries(ALL_CATEGORIES).map(([k, v]) => [String(v), k]));
  const apps = has("apps.json") ? load<App[]>("apps.json") : [];
  const known = new Set(apps.map((a) => a.id));
  log(`Searching the App Store for "${term}"…`);
  const r = await apple.search(term);
  if (!r.ok) throw new Error(`App Store search failed (HTTP ${r.status}).`);
  const fresh: App[] = r.apps
    .filter((a) => !known.has(a.id))
    .map((a): App => ({ ...a, category: a.genreIds.map((g) => genreToCat[g]).find(Boolean) || null, source: "search" }))
    .filter((a) => !!a.category);
  apps.push(...fresh);
  save("apps.json", apps);
  log(`${r.apps.length} results · ${fresh.length} new apps added.`);
  if (fresh.length) await recent({}, log);
  if (fresh.length && llm.isReady()) await labelApps(log, { ids: fresh.map((a) => a.id) });
  log("Done.");
}

// Remove a category from the list. Its data stays on disk, so adding it back is instant.
export function removeCategory(name: string): string[] {
  const cats = getCategories().filter((c) => c !== name);
  setCategories(cats);
  return cats;
}

// 2. Recent dissatisfaction: share of 1–2★ in each app's latest ~50 reviews. Free, no Claude.
export async function recent({ force = false, aiOnly = false, ids }: { force?: boolean; aiOnly?: boolean; ids?: string[] } = {}, log: Log = console.log): Promise<App[]> {
  const apps = load<App[]>("apps.json");
  const weekAgo = Date.now() - 7 * 864e5;
  const only = ids ? new Set(ids) : null;
  const todo = apps.filter((a) => a.ratingCount >= RECENT_MIN_RATINGS && (!aiOnly || a.ai === "core") && (!only || only.has(a.id)) &&
    (force || !a.recent || new Date(a.recent.checkedAt).getTime() < weekAgo));
  log(`Checking recent reviews for ${todo.length} ${aiOnly ? "AI " : ""}apps (${RECENT_MIN_RATINGS.toLocaleString()}+ ratings)…`);
  let done = 0;
  for (const a of todo) {
    if (done) {
      try { checkStop(); } catch (e) { save("apps.json", apps); log(`Stopped after ${done}/${todo.length}. Progress is saved.`); throw e; }
    }
    const r = await apple.reviews(a.id, 1);
    // Busy app: its 50 reviews span only days. Read more pages until they reach RECENT_DEEP_DAYS back.
    for (let page = 2; page <= RECENT_MAX_PAGES && r.length >= 50 * (page - 1); page++) {
      const oldest = r.map((x) => x.date).filter(Boolean).sort()[0];
      if (!oldest || Date.now() - Date.parse(oldest) >= RECENT_DEEP_DAYS * 864e5) break;
      const more = await apple.reviewsPage(a.id, page);
      if (!more.length) break;
      const seen = new Set(r.map((x) => x.id));
      r.push(...more.filter((x) => !seen.has(x.id)));
    }
    const low = r.filter((x) => x.rating <= 2).length;
    const hist = [1, 2, 3, 4, 5].map((s) => r.filter((x) => x.rating === s).length) as [number, number, number, number, number];
    const dated = r.filter((x) => x.date).map((x) => [x.date!.slice(0, 10), x.rating] as [string, number]);
    a.recent = { count: r.length, low, share: r.length ? low / r.length : 0, hist, dated, checkedAt: new Date().toISOString() };
    // Keep the review texts too (newest 200), so the reviews behind any number can be read without asking Apple again.
    store.set(dkey(`reviews/${a.id}.json`), { at: a.recent.checkedAt, reviews: [...r].sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 200)
      .map((x) => ({ id: x.id, rating: x.rating, date: x.date, title: x.title, text: x.text, version: x.version })) });
    done++;
    // Save before logging, so the UI's live refresh always sees what the counter says.
    if (done % 10 === 0 || done === todo.length) { save("apps.json", apps); log(`checked ${done}/${todo.length}`); }
  }
  save("apps.json", apps);
  snapshot(apps);
  return apps;
}

// 3. Filter + rank with plain code.
export function score(opts: FilterOptions = {}, log: Log = console.log): RankedApp[] {
  const categories = opts.aiOnly || opts.query?.trim() ? null : opts.categories ?? getCategories();
  const ranked = filterRank(load<App[]>("apps.json"), { ...opts, categories });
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
  // Remember which filter produced these jobs, so the UI can say when they're outdated.
  const { limit, ...filter } = opts;
  save("groups_meta.json", { filter, at: new Date().toISOString() });
  return { classified, groups };
}

// 5. Reviews for the chosen apps; Claude labels them with one shared problem list; code counts.
export async function analyze({ job, appIds, stars, days, play, countries }: { job?: string; appIds?: string[]; stars?: number[]; days?: number; play?: boolean; countries?: string[] } = {}, log: Log = console.log) {
  // Other App Store countries to read the same apps in (each adds up to 2 pages of reviews per app).
  const extra = [...new Set((countries || []).map((c) => String(c).toLowerCase()).filter((c) => /^[a-z]{2}$/.test(c) && c !== getCountry()))].slice(0, 6);
  const all = load<App[]>("apps.json");
  // From the page: a niche and the picked apps. From the terminal: the first group of the last "classify" run.
  const group: { job: string; apps: App[] } | undefined = job && appIds?.length ? { job, apps: [] as App[] } : has("groups.json") ? (job ? load<JobGroup[]>("groups.json").find((g) => g.job === job) : load<JobGroup[]>("groups.json")[0]) as { job: string; apps: App[] } | undefined : undefined;
  if (!group) throw new Error(`No group "${job ?? ""}". Pick a group first.`);
  const pool: App[] = appIds?.length ? appIds.map((id) => all.find((a) => a.id === id)).filter((a): a is App => !!a) : group.apps.slice(0, ANALYZE_MAX);
  const chosen = pool;
  if (!chosen.length) throw new Error("No apps selected.");
  log(`Analyzing "${group.job}": ${chosen.map((a) => a.name).join(", ")}`);
  // Optional time window: only reviews from the last `days` (the filter's "Reviews from").
  const since = days && days > 0 ? Date.now() - days * 864e5 : undefined;
  const inWindow = (r: Review) => !since || (!!r.date && Date.parse(r.date) >= since);
  const withReviews = [];
  let playOk = !!play;
  for (const a of chosen) {
    checkStop();
    const store = (await apple.reviews(a.id, REVIEW_PAGES, since)).filter(inWindow).map((r) => ({ ...r, country: getCountry() }));
    const abroad: Review[] = [];
    for (const c of extra) {
      checkStop();
      const more = (await apple.reviews(a.id, 2, since, c)).filter(inWindow).map((r) => ({ ...r, id: `${c}:${r.id}`, country: c }));
      abroad.push(...more);
    }
    let fromPlay: Review[] = [];
    if (playOk) {
      try {
        if (a.play === undefined) { a.play = await findPlayApp(a); const ref = all.find((x) => x.id === a.id); if (ref) ref.play = a.play; }
        if (a.play) fromPlay = await playReviews(a.play.appId, { days });
        log(`${a.name}: ${a.play ? `Google Play “${a.play.title}”` : "not found on Google Play"}`);
      } catch (e) {
        log(`Google Play unavailable (${(e as Error).message}). Going on with App Store reviews only.`);
        playOk = false;
      }
    }
    const reviews = [...store, ...abroad, ...fromPlay];
    log(`${a.name}: ${store.length} App Store${extra.length ? ` + ${abroad.length} from ${extra.map((c) => c.toUpperCase()).join("/")}` : ""}${play ? ` + ${fromPlay.length} Google Play` : ""} reviews${since ? ` from the last ${days} days` : ""}`);
    if (reviews.length) withReviews.push({ ...a, reviews });
  }
  if (play) save("apps.json", all);
  if (!withReviews.length) throw new Error("None of the selected apps returned reviews.");
  save("candidates.json", withReviews.map(({ reviews, ...a }) => a));
  const result = { ...(await labelGroup(group.job, withReviews, log, stars?.length ? stars : [1, 2])), ...(since ? { days } : {}) };
  log(`tokens used: ${result.tokens.input.toLocaleString()} in, ${result.tokens.output.toLocaleString()} out`);
  // Keep every run: saved to data/runs/ with the apps, niche, model and results.
  const top = countThemes(result)[0];
  const meta = saveRun(result, withReviews, `${llm.current().provider.label} · ${llm.current().model}`, top ? top.label : null);
  save("labelled.json", [{ ...result, runId: meta.id }]);
  log(`saved run ${meta.id}`);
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
  try { fs.writeFileSync("report.html", html); log("wrote report.html"); } catch { /* read-only disk (hosted): the page still gets the HTML */ }
  return html;
}

// Label every app's niche ("job") once and keep it in apps.json, so groups can be built
// live in plain code for any filter. New apps get labelled as they arrive.
import * as llm from "./llm.ts";
import { LABEL_NICHE_BATCH, NICHE_MIN_RATINGS } from "./config.ts";
import { save, load, has, checkStop, StopError } from "./util.ts";
import type { App, ClassifiedApp, Log } from "./types.ts";

const SYSTEM = (known: string[]) =>
  "You sort App Store apps. For each app return:\n" +
  '- kind: "product" if users could switch to a competing app that does the same job; ' +
  '"companion" if it mainly gives access to one company\'s service, account, device, venue or a government process ' +
  "(banks, credit cards, airlines, carriers, insurers, gyms, TV providers, smart-home devices, visa or tax apps).\n" +
  '- job: 2-4 lowercase words for the main job it does (e.g. "tv remote", "habit tracker", "pdf editor", "vpn"). ' +
  "Name the job, not the brand or a feature. Use exactly the same words for apps that do the same job.\n" +
  (known.length ? `Reuse one of these existing jobs whenever it fits: ${known.join(", ")}.\n` : "") +
  'Return JSON only: [{"id":"...","kind":"product","job":"tv remote"}]';

export const needsLabel = (a: App) => !a.job && a.ratingCount >= NICHE_MIN_RATINGS;

function topJobs(apps: App[], n: number): string[] {
  const c = new Map<string, number>();
  for (const a of apps) if (a.job && a.kind === "product") c.set(a.job, (c.get(a.job) || 0) + 1);
  return [...c.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([j]) => j);
}

export async function labelApps(log: Log = console.log, { ids }: { ids?: string[] } = {}): Promise<void> {
  if (!llm.isReady()) throw new Error("Set up a model first (top left).");
  const apps = load<App[]>("apps.json");
  // Free head start: reuse labels from earlier "Group" runs.
  if (has("classified.json")) {
    const byId = new Map(apps.map((a) => [a.id, a]));
    for (const c of load<ClassifiedApp[]>("classified.json")) {
      const a = byId.get(c.id);
      if (a && !a.job && c.kind !== "unknown" && c.job !== "unclassified") { a.job = c.job; a.kind = c.kind; }
    }
  }
  const only = ids ? new Set(ids) : null;
  const todo = apps.filter((a) => needsLabel(a) && (!only || only.has(a.id)))
    .sort((a, b) => b.ratingCount - a.ratingCount); // biggest first, so a stop still leaves the useful ones done
  log(`Labelling the niche of ${todo.length} apps (${LABEL_NICHE_BATCH} per call)…`);
  let done = 0, tin = 0, tout = 0;
  try {
    for (let i = 0; i < todo.length; i += LABEL_NICHE_BATCH) {
      if (i) checkStop();
      const batch = todo.slice(i, i + LABEL_NICHE_BATCH);
      const input = batch.map((a) => ({ id: a.id, name: a.name, developer: a.developer, category: a.category, about: (a.blurb || "").slice(0, 160) }));
      const { data, usage } = await llm.askJSON<{ id: string; kind: string; job: string }[]>(SYSTEM(topJobs(apps, 250)), JSON.stringify(input), { maxTokens: 8000 });
      tin += usage.input_tokens; tout += usage.output_tokens;
      const byId = new Map((Array.isArray(data) ? data : []).map((r) => [String(r.id), r]));
      for (const a of batch) {
        const r = byId.get(a.id);
        if (!r?.job) continue;
        a.job = String(r.job).toLowerCase().trim();
        a.kind = r.kind === "companion" ? "companion" : "product";
        done++;
      }
      save("apps.json", apps);
      log(`labelled ${Math.min(i + LABEL_NICHE_BATCH, todo.length)}/${todo.length}`);
    }
  } catch (e) {
    save("apps.json", apps);
    if (e instanceof StopError) log(`Stopped after ${done} apps. Progress is saved.`);
    throw e;
  }
  if (done) await mergeJobs(apps, log).then((u) => { tin += u.input_tokens; tout += u.output_tokens; });
  log(`${done} apps labelled · tokens ${tin.toLocaleString()} in / ${tout.toLocaleString()} out`);
}

// One cheap pass over the job names: merge ones that mean the same job ("universal remote" → "tv remote").
async function mergeJobs(apps: App[], log: Log): Promise<llm.Usage> {
  const counts = new Map<string, number>();
  for (const a of apps) if (a.job && a.kind === "product") counts.set(a.job, (counts.get(a.job) || 0) + 1);
  const jobs = [...counts.entries()].sort((x, y) => y[1] - x[1]).map(([j, n]) => `${j} (${n})`);
  if (jobs.length < 2) return { input_tokens: 0, output_tokens: 0 };
  const system =
    "These are niche names for App Store apps, with how many apps have each. Find names that mean the SAME job " +
    "(a user would see them as direct competitors) and map each duplicate to the most common name. " +
    "Do not merge related but different jobs (\"pdf editor\" and \"pdf scanner\" stay apart). " +
    'Return JSON only: {"merge":{"duplicate name":"kept name"}}';
  const { data, usage } = await llm.askJSON<{ merge: Record<string, string> }>(system, jobs.join("\n"), { maxTokens: 6000 });
  const merge = Object.fromEntries(Object.entries(data?.merge || {}).filter(([from, to]) => from !== to && counts.has(to)));
  let n = 0;
  for (const a of apps) if (a.job && merge[a.job]) { a.job = merge[a.job]; n++; }
  save("apps.json", apps);
  // Filled markets follow their job's new name.
  if (has("markets.json")) {
    const markets = load<Record<string, any>>("markets.json");
    for (const [from, to] of Object.entries(merge)) if (markets[from] && !markets[to]) { markets[to] = markets[from]; delete markets[from]; }
    save("markets.json", markets);
  }
  log(`${Object.keys(merge).length} duplicate niche names merged (${n} apps)`);
  return usage;
}

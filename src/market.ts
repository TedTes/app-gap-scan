// A "market" = every app doing one job, not just the 1–2 famous apps that made the top 40.
// fillMarket: search the App Store for the job, keep the apps that really do it, check their reviews.
// marketStats: plain-code numbers for a whole group, so groups can be ranked by opportunity.
import * as apple from "./apple.ts";
import * as llm from "./llm.ts";
import { ALL_CATEGORIES, BIG_DEVELOPERS, MARKET_SEARCH_KEEP } from "./config.ts";
import { starShare } from "./score.ts";
import { recent } from "./pipeline.ts";
import { save, load, has, checkStop } from "./util.ts";
import type { App, Log } from "./types.ts";

export interface Market { term: string; ids: string[]; searched: number; kept: number; filledAt: string }
export type Markets = Record<string, Market>;

export const loadMarkets = (): Markets => (has("markets.json") ? load<Markets>("markets.json") : {});

export async function fillMarket(job: string, log: Log = console.log): Promise<Market> {
  if (!job.trim()) throw new Error("No niche given.");
  log(`Searching the App Store for "${job}"…`);
  const r = await apple.search(job);
  if (!r.ok) throw new Error(`App Store search failed (HTTP ${r.status}).`);
  const results = r.apps.slice(0, MARKET_SEARCH_KEEP);
  checkStop();

  // Search matches words, not jobs ("tv remote" also finds TV guides). One small model call
  // keeps only apps whose main purpose is the job. Without a model, keep them all.
  let keep = results;
  if (llm.isReady() && results.length) {
    const system =
      `You check App Store search results. Return the ids of apps whose MAIN purpose is "${job}". ` +
      "Leave out apps that only mention it, do something adjacent, or give access to one company's service. " +
      'Return JSON only: {"ids":["..."]}';
    const input = results.map((a) => ({ id: a.id, name: a.name, developer: a.developer, about: (a.blurb || "").slice(0, 140) }));
    const { data, usage } = await llm.askJSON<{ ids: string[] }>(system, JSON.stringify(input), { maxTokens: 3000 });
    const ok = new Set((data?.ids || []).map(String));
    keep = results.filter((a) => ok.has(a.id));
    log(`${results.length} search results · ${keep.length} do the job · tokens ${usage.input_tokens} in / ${usage.output_tokens} out`);
  } else log(`${results.length} search results (no model set up, so all are kept)`);

  // Add new apps to the data; refresh details of ones we already have.
  const apps = load<App[]>("apps.json");
  const byId = new Map(apps.map((a) => [a.id, a]));
  const genreToCat = Object.fromEntries(Object.entries(ALL_CATEGORIES).map(([k, v]) => [String(v), k]));
  let added = 0;
  for (const a of keep) {
    const had = byId.get(a.id);
    if (had) { Object.assign(had, { ...a, category: had.category, source: had.source, recent: had.recent, ai: had.ai ?? a.ai, job: had.job ?? job, kind: had.kind ?? "product" }); continue; }
    // The model just confirmed these do the job, so they join the niche directly.
    const app: App = { ...a, category: a.genreIds.map((g) => genreToCat[g]).find(Boolean) || null, source: "search", job, kind: "product" };
    apps.push(app); byId.set(app.id, app); added++;
  }
  save("apps.json", apps);
  log(`${added} new apps added`);

  const ids = [...new Set([...apps.filter((a) => a.job === job && a.kind === "product").map((a) => a.id), ...keep.map((a) => a.id)])];
  await recent({ ids }, log);
  const market: Market = { term: job, ids, searched: results.length, kept: keep.length, filledAt: new Date().toISOString() };
  const markets = loadMarkets(); markets[job] = market; save("markets.json", markets);
  log(`Market for "${job}": ${ids.length} apps.`);
  return market;
}

export interface MarketStats {
  apps: number; checked: number; demand: number;
  typical: number | null;                       // median share of the chosen stars across checked apps
  best: { name: string; share: number } | null; // the happiest credible competitor
  big: string[];                                // big-company apps in the market
  opportunity: number | null;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
export const isBig = (a: Pick<App, "developer">) => BIG_DEVELOPERS.test(a.developer || "");

// members: the apps of one group (its own apps plus its filled market), with fresh data.
export function marketStats(members: App[], stars: number[]): MarketStats {
  const checked = members.map((a) => ({ a, s: starShare(a, stars) })).filter((x): x is { a: App; s: number } => x.s !== null);
  const credible = checked.filter((x) => x.a.ratingCount >= 1000);
  const pool = credible.length ? credible : checked;
  const bestX = pool.length ? pool.reduce((m, x) => (x.s < m.s ? x : m)) : null;
  const demand = members.reduce((n, a) => n + a.ratingCount, 0);
  const big = [...new Set(members.filter(isBig).map((a) => a.developer))];
  // How unhappy even the best credible app is, scaled by how many people use this kind of app.
  // Markets with a big company in them are hard to win, so they rank lower.
  const opportunity = bestX && checked.length >= 3 ? Math.round(bestX.s * Math.log10(1 + demand) * (big.length ? 0.4 : 1) * 100) / 100 : null;
  return { apps: members.length, checked: checked.length, demand, typical: median(checked.map((x) => x.s)),
    best: bestX ? { name: bestX.a.name, share: bestX.s } : null, big, opportunity };
}

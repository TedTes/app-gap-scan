// The app view: what the page, the read API and the MCP tools see of each app (compact, no review texts).
import { hasRecent } from "./score.ts";
import { isBig, loadMarkets, marketStats } from "./market.ts";
import { growth } from "./history.ts";
import type { App } from "./types.ts";

// Review dates, compact: each checked review as age in days × 10 + stars (e.g. 452 = 45 days ago, 2★).
// engine.js works out time windows, monthly rates, trends and spikes from these.
function byDate(a: App): { span?: [string, string]; rv?: number[] } {
  const d = hasRecent(a) ? a.recent!.dated : undefined;
  if (!d?.length) return {};
  const days = d.map(([t]) => t).sort();
  const now = Date.now();
  const rv = d.filter(([, s]) => s >= 1 && s <= 5).map(([t, s]) => Math.max(0, Math.floor((now - Date.parse(t + "T12:00:00Z")) / 864e5)) * 10 + s);
  return { span: [days[0], days.at(-1)!], rv };
}
export const daysSince = (iso: string | null | undefined) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 864e5)) : null);

export type AppView = ReturnType<typeof appViews>[number];
export function appViews(apps: App[]) {
  const grow = growth();
  return apps.map((a) => ({ id: a.id, name: a.name, category: a.category, rating: a.rating, ratingCount: a.ratingCount,
    low: hasRecent(a) ? a.recent!.share : null, n: hasRecent(a) ? a.recent!.count : 0, hist: hasRecent(a) ? a.recent!.hist ?? null : null,
    ai: a.ai === "core", search: a.source === "search", job: a.job ?? null, kind: a.kind ?? null, dev: a.developer, big: isBig(a), ...byDate(a),
    upd: daysSince(a.lastUpdate), rel: daysSince(a.released), grow: grow.get(a.id)?.perMonth ?? null, gross: a.grossing ? a.grossing.rank : a.grossing === null ? 0 : null }));
}

// Filled markets, keyed by niche: members = every app labelled with that niche + the market's search results.
export function marketsState(apps: App[]) {
  const markets = loadMarkets();
  const byId = new Map(apps.map((a) => [a.id, a]));
  return Object.fromEntries(Object.entries(markets).map(([job, m]) => {
    const ids = new Set([...apps.filter((a) => a.job === job && a.kind === "product").map((a) => a.id), ...m.ids]);
    const members = [...ids].map((id) => byId.get(id)).filter((a): a is App => !!a);
    return [job, { at: m.filledAt, ids: [...ids], stats: marketStats(members, [1, 2]) }];
  }));
}


// The page's demand signals, for the server side (watchlist summaries). Same rules as ui.html.
import type { App } from "./types.ts";

const ageDays = (d: string) => Math.max(0, Math.floor((Date.now() - Date.parse(d + "T12:00:00Z")) / 864e5));
const reviews = (a: App) => (a.recent?.dated || []).map(([d, s]) => ({ age: ageDays(d), s }));

/** Reviews with the chosen stars per month, over the last `days` (scaled up when the checked reviews cover less). */
export function perMonth(a: App, stars = [1, 2], days = 90): number | null {
  const r = reviews(a);
  if (!r.length) return null;
  const span = Math.max(1, ...r.map((x) => x.age)), d = Math.min(days, span);
  return (r.filter((x) => x.age <= d && stars.includes(x.s)).length / d) * 30;
}

/** The chosen stars' share in the last 30 days is 20+ points above the 31–365 days before. */
export function isSpiking(a: App, stars = [1, 2]): boolean {
  const r = reviews(a), now = r.filter((x) => x.age <= 30), before = r.filter((x) => x.age > 30 && x.age <= 365);
  if (now.length < 10 || before.length < 10) return false;
  const sh = (xs: typeof r) => xs.filter((x) => stars.includes(x.s)).length / xs.length;
  return sh(now) - sh(before) >= 0.2;
}

/** No update for a year, still 5+ reviews in the last 90 days. */
export function isAbandoned(a: App): boolean {
  if (!a.lastUpdate || Date.now() - Date.parse(a.lastUpdate) < 365 * 864e5) return false;
  return reviews(a).filter((x) => x.age <= 90).length >= 5;
}

// Saved history: each app's rating count and unhappy share, one entry per week at most, so niche
// growth can be measured over time (the review feed can't show it for busy apps).
// data/history.json: { "<app id>": [["2026-12-28", ratingCount, share or null], ...] }
import type { App } from "./types.ts";
import { has, load, save } from "./util.ts";

type Entry = [string, number, number | null];
const KEEP = 26; // about six months of weekly entries

export function snapshot(apps: App[]): void {
  const h: Record<string, Entry[]> = has("history.json") ? load("history.json") : {};
  const today = new Date().toISOString().slice(0, 10);
  for (const a of apps) {
    if (!a.ratingCount) continue;
    const list = (h[a.id] ??= []);
    const e: Entry = [today, a.ratingCount, a.recent ? Math.round(a.recent.share * 1000) / 1000 : null];
    const last = list.at(-1);
    // Within 6 days of the last entry: update it instead of adding one.
    if (last && Date.parse(today) - Date.parse(last[0]) < 6 * 864e5) list[list.length - 1] = e;
    else list.push(e);
    if (list.length > KEEP) list.splice(0, list.length - KEEP);
  }
  save("history.json", h);
}

/** New ratings per month, from the oldest and newest saved entries (needs 14+ days between them). */
export function growth(): Map<string, { perMonth: number; days: number }> {
  const out = new Map<string, { perMonth: number; days: number }>();
  if (!has("history.json")) return out;
  const h = load<Record<string, Entry[]>>("history.json");
  for (const [id, list] of Object.entries(h)) {
    if (list.length < 2) continue;
    const [a, b] = [list[0], list.at(-1)!];
    const days = (Date.parse(b[0]) - Date.parse(a[0])) / 864e5;
    if (days < 14) continue;
    out.set(id, { perMonth: Math.round(((b[1] - a[1]) / days) * 30), days: Math.round(days) });
  }
  return out;
}

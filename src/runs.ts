// History of Analyze runs: one JSON file per run in data/runs/. No database needed at this scale.
import fs from "node:fs";
import path from "node:path";
import { dataDir, save, getCountry } from "./util.ts";
import type { App, LabelledGroup } from "./types.ts";
import { countThemes } from "./report.ts";

const runsDir = () => path.join(dataDir(), "runs");

export interface RunMeta {
  id: string; at: string; job: string; stars: number[]; mood: string;
  apps: { id: string; name: string; developer: string; ratingCount: number; rating: number; low: number | null }[];
  reviews: number; model: string; tokens: { input: number; output: number }; topTheme: string | null;
  /** Share of reviews saying they left or want an alternative (runs from before this have none). */
  switching?: number | null;
  /** Only reviews from the last N days; Google Play reviews included. */
  days?: number; play?: number; country?: string;
}
export interface RunFile extends RunMeta { labelled: LabelledGroup; candidates: unknown[] }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "run";

export function saveRun(result: LabelledGroup, candidates: (App & { reviews?: unknown })[], model: string, topTheme: string | null): RunMeta {
  fs.mkdirSync(runsDir(), { recursive: true });
  const at = new Date().toISOString();
  const id = `${at.slice(0, 19).replace(/[:T]/g, "-")}-${slug(result.category)}`;
  const meta: RunMeta = {
    id, at, job: result.category, stars: result.stars ?? [1, 2], mood: result.mood ?? "unhappy",
    apps: candidates.map((a) => ({ id: a.id, name: a.name, developer: a.developer, ratingCount: a.ratingCount, rating: a.rating, low: a.recent?.share ?? null })),
    reviews: result.reviews.length, model, tokens: result.tokens, topTheme,
    switching: result.reviews.some((r) => r.switch !== undefined) ? result.reviews.filter((r) => r.switch).length / Math.max(1, result.reviews.length) : null,
    days: result.days, play: result.reviews.filter((r) => r.source === "play").length, country: getCountry(),
  };
  const file: RunFile = { ...meta, labelled: result, candidates: candidates.map(({ reviews, ...a }) => a) };
  fs.writeFileSync(path.join(runsDir(), id + ".json"), JSON.stringify(file));
  return meta;
}

export function listRuns(): RunMeta[] {
  if (!fs.existsSync(runsDir())) return [];
  return fs.readdirSync(runsDir()).filter((f) => f.endsWith(".json")).map((f) => {
    try { const { labelled, candidates, ...meta } = JSON.parse(fs.readFileSync(path.join(runsDir(), f), "utf8")) as RunFile; return meta; }
    catch { return null; }
  }).filter((m): m is RunMeta => !!m).sort((a, b) => b.at.localeCompare(a.at));
}

// Make a past run the current one: the Results page and report show it again.
/** A run's full file (for the niche brief). */
export function readRun(id: string): RunFile {
  if (!/^[\w-]+$/.test(id)) throw new Error("Bad run id.");
  const p = path.join(runsDir(), id + ".json");
  if (!fs.existsSync(p)) throw new Error("Run not found.");
  return JSON.parse(fs.readFileSync(p, "utf8")) as RunFile;
}

export function openRun(id: string): RunMeta {
  if (!/^[\w-]+$/.test(id)) throw new Error("Bad run id.");
  const p = path.join(runsDir(), id + ".json");
  if (!fs.existsSync(p)) throw new Error("Run not found.");
  const { labelled, candidates, ...meta } = JSON.parse(fs.readFileSync(p, "utf8")) as RunFile;
  save("labelled.json", [{ ...labelled, runId: meta.id }]);
  save("candidates.json", candidates);
  return meta;
}

// First start with history: keep the last run from before history existed.
export function migrateCurrent(): void {
  const cur = path.join(dataDir(), "labelled.json");
  if (!fs.existsSync(cur) || listRuns().length) return;
  try {
    const [g] = JSON.parse(fs.readFileSync(cur, "utf8")) as LabelledGroup[];
    if (!g || g.runId) return;
    const candPath = path.join(dataDir(), "candidates.json");
    const cands = fs.existsSync(candPath) ? JSON.parse(fs.readFileSync(candPath, "utf8")) : [];
    const meta = saveRun(g, cands, "earlier run", countThemes(g)[0]?.label ?? null);
    save("labelled.json", [{ ...g, runId: meta.id }]);
  } catch { /* keep going without history */ }
}

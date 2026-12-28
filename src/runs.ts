// History of Analyze runs: one JSON file per run in data/runs/. No database needed at this scale.
import fs from "node:fs";
import path from "node:path";
import { DATA, save } from "./util.ts";
import type { App, LabelledGroup } from "./types.ts";
import { countThemes } from "./report.ts";

const DIR = path.join(DATA, "runs");

export interface RunMeta {
  id: string; at: string; job: string; stars: number[]; mood: string;
  apps: { id: string; name: string; developer: string; ratingCount: number; rating: number; low: number | null }[];
  reviews: number; model: string; tokens: { input: number; output: number }; topTheme: string | null;
}
interface RunFile extends RunMeta { labelled: LabelledGroup; candidates: unknown[] }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "run";

export function saveRun(result: LabelledGroup, candidates: (App & { reviews?: unknown })[], model: string, topTheme: string | null): RunMeta {
  fs.mkdirSync(DIR, { recursive: true });
  const at = new Date().toISOString();
  const id = `${at.slice(0, 19).replace(/[:T]/g, "-")}-${slug(result.category)}`;
  const meta: RunMeta = {
    id, at, job: result.category, stars: result.stars ?? [1, 2], mood: result.mood ?? "unhappy",
    apps: candidates.map((a) => ({ id: a.id, name: a.name, developer: a.developer, ratingCount: a.ratingCount, rating: a.rating, low: a.recent?.share ?? null })),
    reviews: result.reviews.length, model, tokens: result.tokens, topTheme,
  };
  const file: RunFile = { ...meta, labelled: result, candidates: candidates.map(({ reviews, ...a }) => a) };
  fs.writeFileSync(path.join(DIR, id + ".json"), JSON.stringify(file));
  return meta;
}

export function listRuns(): RunMeta[] {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => {
    try { const { labelled, candidates, ...meta } = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")) as RunFile; return meta; }
    catch { return null; }
  }).filter((m): m is RunMeta => !!m).sort((a, b) => b.at.localeCompare(a.at));
}

// Make a past run the current one: the Results page and report show it again.
export function openRun(id: string): RunMeta {
  if (!/^[\w-]+$/.test(id)) throw new Error("Bad run id.");
  const p = path.join(DIR, id + ".json");
  if (!fs.existsSync(p)) throw new Error("Run not found.");
  const { labelled, candidates, ...meta } = JSON.parse(fs.readFileSync(p, "utf8")) as RunFile;
  save("labelled.json", [{ ...labelled, runId: meta.id }]);
  save("candidates.json", candidates);
  return meta;
}

// First start with history: keep the last run from before history existed.
export function migrateCurrent(): void {
  const cur = path.join(DATA, "labelled.json");
  if (!fs.existsSync(cur) || listRuns().length) return;
  try {
    const [g] = JSON.parse(fs.readFileSync(cur, "utf8")) as LabelledGroup[];
    if (!g || g.runId) return;
    const candPath = path.join(DATA, "candidates.json");
    const cands = fs.existsSync(candPath) ? JSON.parse(fs.readFileSync(candPath, "utf8")) : [];
    const meta = saveRun(g, cands, "earlier run", countThemes(g)[0]?.label ?? null);
    save("labelled.json", [{ ...g, runId: meta.id }]);
  } catch { /* keep going without history */ }
}

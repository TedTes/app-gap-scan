import { LABEL_BATCH } from "./config.ts";
import { askJSON } from "./llm.ts";
import { chunk, checkStop } from "./util.ts";
import type { LabelledGroup, Log, Mood, Review, Theme } from "./types.ts";
import { moodOf } from "./score.ts";

type AppWithReviews = { id: string; reviews: Review[] };
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);
const fmt = (r: Review) => ({ id: r.id, stars: r.rating, text: clip(`${r.title}. ${r.text}`, 600) });

// Step A: one theme list per job, so themes are comparable across apps.
// The chosen stars set the direction: problems (low stars), praise (high stars), or both.
async function buildTaxonomy(job: string, reviews: Review[], mood: Mood) {
  const pick = (f: (r: Review) => boolean, n: number) => reviews.filter(f).slice(0, n).map(fmt);
  const sample = mood === "unhappy" ? pick((r) => r.rating <= 3, 150)
    : mood === "loved" ? pick((r) => r.rating >= 4, 150)
    : [...pick((r) => r.rating <= 2, 75), ...pick((r) => r.rating >= 4, 75)];
  const what = mood === "unhappy" ? "the 6-12 distinct PROBLEMS users complain about"
    : mood === "loved" ? "the 6-12 distinct things users PRAISE or value most"
    : "the 4-6 biggest PROBLEMS users complain about and the 4-6 things they PRAISE most";
  const system =
    `You analyze app store reviews. From the reviews given, list ${what}. ` +
    'Each theme: short snake_case id, a plain-English label of at most 6 words, and kind "problem" or "praise". Merge near-duplicates. ' +
    'Return JSON only: [{"id":"sync_data_loss","label":"Sync loses or deletes data","kind":"problem"}]';
  const { data: themes, usage } = await askJSON<Theme[]>(system, `Apps that do this job: ${job}\nReviews:\n${JSON.stringify(sample)}`);
  if (!Array.isArray(themes) || !themes.length) throw new Error("The model didn't return a theme list.");
  return { themes: themes.map((t) => ({ ...t, kind: t.kind === "praise" ? "praise" as const : "problem" as const })), usage };
}

// Step B: label every review against that fixed list. The model only labels; code counts.
async function labelBatch(themes: Theme[], batch: Review[]) {
  const system =
    "Assign each review 0-3 theme ids from the list. Use [] if none of the themes fit. " +
    'Use only ids from the list. Return JSON only: [{"id":"<review id>","themes":["theme_id"]}]';
  const user = `Themes:\n${JSON.stringify(themes)}\n\nReviews:\n${JSON.stringify(batch.map(fmt))}`;
  const { data: rows, usage } = await askJSON<{ id: string; themes?: string[] }[]>(system, user);
  return { rows: Array.isArray(rows) ? rows : [], usage };
}

export async function labelGroup(job: string, apps: AppWithReviews[], log: Log = console.log, stars: number[] = [1, 2]): Promise<LabelledGroup> {
  const mood = moodOf(stars);
  const all = apps.flatMap((a) => a.reviews.map((r) => ({ ...r, appId: a.id })));
  log(`${job}: ${all.length} reviews from ${apps.length} apps`);
  const tokens = { input: 0, output: 0 };
  const add = (u?: { input_tokens?: number; output_tokens?: number }) => {
    tokens.input += u?.input_tokens || 0;
    tokens.output += u?.output_tokens || 0;
  };

  const { themes, usage } = await buildTaxonomy(job, all, mood);
  add(usage);
  const valid = new Set(themes.map((t) => t.id));
  log(`themes: ${themes.map((t) => t.label).join(" · ")}`);

  const labels: Record<string, string[]> = {};
  for (const batch of chunk(all, LABEL_BATCH)) {
    checkStop();
    try {
      const { rows, usage } = await labelBatch(themes, batch);
      add(usage);
      for (const row of rows) labels[String(row.id)] = (row.themes || []).filter((t) => valid.has(t));
    } catch (e) {
      log(`batch skipped: ${(e as Error).message}`);
    }
    log(`labelled ${Object.keys(labels).length}/${all.length}`);
  }
  return { category: job, stars, mood, themes, tokens, reviews: all.map((r) => ({ ...r, themes: labels[r.id] || [] })) };
}

import { LABEL_BATCH } from "./config.ts";
import { askJSON } from "./llm.ts";
import { chunk, checkStop } from "./util.ts";
import type { LabelledGroup, Log, Review, Theme } from "./types.ts";

type AppWithReviews = { id: string; reviews: Review[] };
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);
const fmt = (r: Review) => ({ id: r.id, stars: r.rating, text: clip(`${r.title}. ${r.text}`, 600) });

// Step A: one problem list per job, so themes are comparable across apps.
async function buildTaxonomy(job: string, reviews: Review[]) {
  const sample = reviews.filter((r) => r.rating <= 3).slice(0, 150).map(fmt);
  const system =
    "You analyze app store reviews. From the reviews given, list the 6-12 distinct PROBLEMS users complain about. " +
    "Each theme: short snake_case id and a plain-English label of at most 6 words. Merge near-duplicates. " +
    'Return JSON only: [{"id":"sync_data_loss","label":"Sync loses or deletes data"}]';
  const { data: themes, usage } = await askJSON<Theme[]>(system, `Apps that do this job: ${job}\nReviews:\n${JSON.stringify(sample)}`);
  if (!Array.isArray(themes) || !themes.length) throw new Error("The model didn't return a problem list.");
  return { themes, usage };
}

// Step B: label every review against that fixed list. The model only labels; code counts.
async function labelBatch(themes: Theme[], batch: Review[]) {
  const system =
    "Assign each review 0-3 theme ids from the list. Use [] if the review has no complaint. " +
    'Use only ids from the list. Return JSON only: [{"id":"<review id>","themes":["theme_id"]}]';
  const user = `Themes:\n${JSON.stringify(themes)}\n\nReviews:\n${JSON.stringify(batch.map(fmt))}`;
  const { data: rows, usage } = await askJSON<{ id: string; themes?: string[] }[]>(system, user);
  return { rows: Array.isArray(rows) ? rows : [], usage };
}

export async function labelGroup(job: string, apps: AppWithReviews[], log: Log = console.log): Promise<LabelledGroup> {
  const all = apps.flatMap((a) => a.reviews.map((r) => ({ ...r, appId: a.id })));
  log(`${job}: ${all.length} reviews from ${apps.length} apps`);
  const tokens = { input: 0, output: 0 };
  const add = (u?: { input_tokens?: number; output_tokens?: number }) => {
    tokens.input += u?.input_tokens || 0;
    tokens.output += u?.output_tokens || 0;
  };

  const { themes, usage } = await buildTaxonomy(job, all);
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
  return { category: job, themes, tokens, reviews: all.map((r) => ({ ...r, themes: labels[r.id] || [] })) };
}

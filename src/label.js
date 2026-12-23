import { LABEL_BATCH } from "./config.js";
import { ask, parseJSON } from "./claude.js";
import { chunk } from "./util.js";

const clip = (s, n) => (s.length > n ? s.slice(0, n) + "…" : s);
const fmt = (r) => ({ id: r.id, stars: r.rating, text: clip(`${r.title}. ${r.text}`, 600) });

// Step A: one taxonomy per category, so themes are comparable across apps.
async function buildTaxonomy(category, reviews) {
  const sample = reviews.filter((r) => r.rating <= 3).slice(0, 150).map(fmt);
  const system =
    "You analyze app store reviews. From the reviews given, list the 6-12 distinct PROBLEMS users complain about. " +
    "Each theme: short snake_case id and a plain-English label of at most 6 words. Merge near-duplicates. " +
    'Return JSON only: [{"id":"sync_data_loss","label":"Sync loses or deletes data"}]';
  const { text, usage } = await ask(system, `Category: ${category}\nReviews:\n${JSON.stringify(sample)}`);
  return { themes: parseJSON(text), usage };
}

// Step B: label every review against that fixed list. The model only labels; code counts.
async function labelBatch(themes, batch) {
  const system =
    "Assign each review 0-3 theme ids from the list. Use [] if the review has no complaint. " +
    "Use only ids from the list. Return JSON only: [{\"id\":\"<review id>\",\"themes\":[\"theme_id\"]}]";
  const user = `Themes:\n${JSON.stringify(themes)}\n\nReviews:\n${JSON.stringify(batch.map(fmt))}`;
  const { text, usage } = await ask(system, user);
  return { rows: parseJSON(text), usage };
}

export async function labelCategory(category, apps) {
  const all = apps.flatMap((a) => a.reviews.map((r) => ({ ...r, appId: a.id })));
  console.log(`  ${category}: ${all.length} reviews from ${apps.length} apps`);
  const tokens = { input: 0, output: 0 };
  const add = (u) => { tokens.input += u?.input_tokens || 0; tokens.output += u?.output_tokens || 0; };

  const { themes, usage } = await buildTaxonomy(category, all);
  add(usage);
  const valid = new Set(themes.map((t) => t.id));
  console.log(`    themes: ${themes.map((t) => t.id).join(", ")}`);

  const labels = {};
  for (const batch of chunk(all, LABEL_BATCH)) {
    try {
      const { rows, usage } = await labelBatch(themes, batch);
      add(usage);
      for (const row of rows) labels[String(row.id)] = (row.themes || []).filter((t) => valid.has(t));
    } catch (e) {
      console.warn(`    batch skipped: ${e.message}`);
    }
    process.stdout.write(`    labelled ${Object.keys(labels).length}/${all.length}\r`);
  }
  console.log("");
  return {
    category,
    themes,
    tokens,
    reviews: all.map((r) => ({ ...r, themes: labels[r.id] || [] })),
  };
}

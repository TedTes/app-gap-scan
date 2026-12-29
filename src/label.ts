import { LABEL_BATCH } from "./config.ts";
import { askJSON } from "./llm.ts";
import { chunk, checkStop } from "./util.ts";
import type { LabelledGroup, Log, Mood, PhraseGroup, Review, Theme } from "./types.ts";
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
    'For each problem also give action: "build" if a new app could win by building something better (a feature, accuracy, speed of a task, design of a workflow), ' +
    '"pricing" if it is about price, subscriptions, paywalls, ads, trials or data lock-in, ' +
    '"table_stakes" if it is basic reliability any app must get right (crashes, bugs, slowness, login, sync errors) and would not win users by itself. ' +
    'For "build" and "pricing" problems also give move: the concrete change a new app would make, at most 10 words (e.g. "one-time price, contacts export free"), never just restating the complaint; ' +
    'and effort: "low", "medium" or "high" for a small team to deliver it. ' +
    'Return JSON only: [{"id":"sync_data_loss","label":"Sync loses or deletes data","kind":"problem","action":"table_stakes"},{"id":"paywall_export","label":"Export locked behind subscription","kind":"problem","action":"pricing","move":"Free export to contacts and CSV","effort":"low"}]';
  const { data: themes, usage } = await askJSON<Theme[]>(system, `Apps that do this job: ${job}\nReviews:\n${JSON.stringify(sample)}`);
  if (!Array.isArray(themes) || !themes.length) throw new Error("The model didn't return a theme list.");
  const act = (a: unknown): Theme["action"] => (a === "build" || a === "pricing" || a === "table_stakes" ? a : "build");
  const eff = (e: unknown): Theme["effort"] => (e === "low" || e === "medium" || e === "high" ? e : undefined);
  const mv = (m: unknown) => (typeof m === "string" && m.trim() ? m.trim().slice(0, 90) : undefined);
  return { themes: themes.map((t) => {
    if (t.kind === "praise") return { id: t.id, label: t.label, kind: "praise" as const };
    const action = act(t.action);
    return { id: t.id, label: t.label, kind: "problem" as const, action, ...(action === "table_stakes" ? {} : { move: mv(t.move), effort: eff(t.effort) }) };
  }), usage };
}

// Step B: label every review against that fixed list. The model only labels; code counts.
// Same call also notes: did they leave or want to, what they ask for, and who they say they are.
type Row = { id: string; themes?: string[]; switch?: boolean; request?: string | null; who?: string | null };
async function labelBatch(themes: Theme[], batch: Review[]) {
  const system =
    "For each review: assign 0-3 theme ids from the list ([] if none fit; only ids from the list). " +
    "switch: true only if the reviewer says they stopped using the app, cancelled, deleted it, switched to another app, or are looking for an alternative. " +
    "request: a feature or change they explicitly ask for, in at most 8 words, else null. " +
    'who: who the reviewer says they are (job, situation or kind of user, e.g. "nurse", "small business owner", "student"), at most 4 words, else null. Never guess. ' +
    'Return JSON only: [{"id":"<review id>","themes":["theme_id"],"switch":false,"request":null,"who":null}]';
  const user = `Themes:\n${JSON.stringify(themes)}\n\nReviews:\n${JSON.stringify(batch.map(fmt))}`;
  const { data: rows, usage } = await askJSON<Row[]>(system, user);
  return { rows: Array.isArray(rows) ? rows : [], usage };
}

// Step C: group short phrases (feature requests, or who the reviewers are) that mean the same thing.
async function groupPhrases(what: string, items: { id: string; text: string }[]) {
  if (items.length < 2) return { groups: items.map((x) => ({ label: x.text, ids: [x.id] })), usage: undefined };
  const system =
    `Group these ${what} into at most 10 groups, each one meaning the same thing. ` +
    "Label each group in plain English, at most 6 words. Use each index once. " +
    'Return JSON only: [{"label":"Export to CSV","items":[0,4,9]}]';
  const { data, usage } = await askJSON<{ label: string; items: number[] }[]>(system, JSON.stringify(items.map((x, i) => [i, x.text])));
  const groups: PhraseGroup[] = (Array.isArray(data) ? data : [])
    .map((g) => ({ label: String(g.label || "").slice(0, 60), ids: [...new Set((g.items || []).map((i) => items[i]?.id).filter(Boolean) as string[])] }))
    .filter((g) => g.label && g.ids.length)
    .sort((a, b) => b.ids.length - a.ids.length);
  return { groups, usage };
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
  const extra: Record<string, Pick<Row, "switch" | "request" | "who">> = {};
  const short = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);
  for (const batch of chunk(all, LABEL_BATCH)) {
    checkStop();
    try {
      const { rows, usage } = await labelBatch(themes, batch);
      add(usage);
      for (const row of rows) {
        labels[String(row.id)] = (row.themes || []).filter((t) => valid.has(t));
        extra[String(row.id)] = { switch: row.switch === true, request: short(row.request, 80), who: short(row.who, 40) };
      }
    } catch (e) {
      log(`batch skipped: ${(e as Error).message}`);
    }
    log(`labelled ${Object.keys(labels).length}/${all.length}`);
  }
  const reviews = all.map((r) => ({ ...r, themes: labels[r.id] || [], ...extra[r.id] }));
  const grouped: { requests?: PhraseGroup[]; who?: PhraseGroup[] } = {};
  for (const [key, what] of [["request", "feature requests from app reviews"], ["who", "descriptions of who wrote app reviews"]] as const) {
    const items = reviews.filter((r) => r[key]).map((r) => ({ id: r.id, text: r[key]! }));
    if (!items.length) { grouped[key === "request" ? "requests" : "who"] = []; continue; }
    checkStop();
    try {
      const { groups, usage } = await groupPhrases(what, items.slice(0, 400));
      add(usage);
      grouped[key === "request" ? "requests" : "who"] = groups;
      log(`${key === "request" ? "feature requests" : "who's asking"}: ${groups.length} groups from ${items.length} reviews`);
    } catch (e) {
      log(`grouping ${key} skipped: ${(e as Error).message}`);
    }
  }
  return { category: job, stars, mood, themes, tokens, reviews, ...grouped };
}

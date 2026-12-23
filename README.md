# app-gap-scan

Finds App Store categories where **many people use an app but are unhappy with it**, then reads the reviews to find the problem they share.

```
Apple charts → app details → score (code) → reviews → LLM labels → count (code) → report.html
```

Only the labelling step uses a model. Scoring and counting are plain code, so the numbers are exact and repeatable.

## Requirements

- Node.js 18 or newer (`node -v`)
- `npm install` once (TypeScript tooling only: `tsx`, `typescript`)
- An API key for one LLM provider (Anthropic, OpenAI, Gemini, OpenRouter, Groq) or a local Ollama model, for the sorting and labelling steps

## 1. Choose an LLM

Sorting apps into jobs and labelling reviews need a model. Any of these work:

| Provider | Key variable | Model variable |
|---|---|---|
| Anthropic (Claude) | `ANTHROPIC_API_KEY` | `CLAUDE_MODEL` (default `claude-sonnet-5-6`) |
| OpenAI | `OPENAI_API_KEY` | `OPENAI_MODEL` |
| Google Gemini | `GEMINI_API_KEY` | `GEMINI_MODEL` |
| OpenRouter | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` |
| Groq | `GROQ_API_KEY` | `GROQ_MODEL` |
| Ollama (local) | none | `OLLAMA_MODEL` (`OLLAMA_HOST` if not localhost:11434) |

Set the key in your terminal before starting, e.g.:

```bash
export ANTHROPIC_API_KEY="sk-ant-..."     # macOS / Linux
# PowerShell: $env:ANTHROPIC_API_KEY="sk-ant-..."
```

Or pick the provider and model in the page (click the model name under the title) and paste a key there. **Keys are never written to disk**: a pasted key lives in memory until the page server stops. The chosen provider and model are saved in `data/settings.json`.

The tool asks the model for strict JSON and retries once if the reply doesn't parse. Larger models are more reliable at this than small local ones.

## 2. Check everything works

```bash
npm run doctor
```

Every line should say `OK`. The Apple feeds are public but unofficial, so this check matters. If the category charts fail, the scan falls back to Apple's overall charts automatically (fewer apps per category).

## 3. Run

### In the browser (recommended)

```bash
npm install       # once
npm run collect   # ~1,000 apps from the App Store charts (free, ~3 min)
npm run ui        # opens http://localhost:4321
```

Start `npm run ui` in the same terminal where you set the key. The page is one bar: the filter sentence on the left, and on the right the four steps (Filter › Group › Analyze › Results) plus a button that always shows the **next step**. Switch between **all apps** and **AI apps** in the data pill (top right). Then:

1. **Filter.** The filter reads as a sentence: *Show **apps in 5 categories** with **20,000+ ratings** where **60%+ of recent reviews are 1–2★***. Click any highlighted part to change it (categories, including adding new ones, live in the first one). **All apps | AI apps** at the top switches the scope. The **data pill** (top right) refreshes data: open it and click **Check** for recent reviews (free, ~8 min): for every app with 5K+ ratings it reads the latest ~50 reviews and measures the share that are 1–2★. Then set the minimum ratings and the 1–2★ threshold. The chart and list update instantly.
   **AI apps:** in the data pill, click **Find** next to AI apps (free, ~10–15 min the first time). It fetches the charts where AI apps cluster (Photo & Video, Education, Graphics & Design…), tags every app as AI from its name and description, and searches the App Store for ~20 AI terms ("ai notes", "ai tutor", "ai headshot"…) to find AI apps outside the top charts. Then pick **AI apps** in the data pill: the chart, list and next steps cover AI apps across all categories.
2. **Group similar apps.** One model call removes companion apps (banks, gyms, visa apps…) and groups real products by the job they do, e.g. "ai chat assistant".
3. **Read the reviews.** Pick a job and its apps (top 5 are pre-selected). Reviews are fetched, the model tags each one, code counts.
4. **Results.** Problems ranked by how many reviews mention them, and how many of the apps share each one.

**Why recent 1–2★ share and not average stars?** App Store averages are inflated: among popular apps the median is about 4.75★, because most star ratings come from in-app prompts that happy users tap. Written reviews lean the other way (median ≈ 40% 1–2★), so the default threshold is 60%: clearly worse than typical. You can still switch to "Average stars" on the page.

### In the terminal

| Step | What it does | Uses a model? |
|---|---|---|
| `npm run collect` | Top free + paid apps per category, plus details | no |
| `npm run ai` | Find and tag AI apps (charts, descriptions, App Store search) | no |
| `npm run recent` | Share of 1–2★ in each app's latest ~50 reviews (`-- --force` to redo) | no |
| `npm run categories -- --add=Travel` | Add a category (`--remove=Finance` to remove; no flag lists them) | no |
| `npm run score` | Keeps apps with 20K+ ratings and 60%+ recent 1–2★, ranks by gap score | no |
| `npm run classify` | Removes companion apps, groups the top 40 by job | **LLM**, one call |
| `npm run analyze` | Reviews for the top job's apps, then labels and counts | **LLM** |
| `npm run report` | Rebuilds `report.html` | no |
| `npm run typecheck` | TypeScript type check | no |

`npm run analyze -- --job="ai chat assistant"` picks a specific job. Add `-- --ai` to `score` or `classify` for AI apps only.

Search terms and AI categories are in `src/config.ts` (`AI_SEARCH_TERMS`, `AI_CATEGORIES`).

**Score** = number of ratings × share of recent reviews with the chosen stars.

**Any star range.** In the "where …" part of the filter, pick which stars count: **Unhappy 1–2★**, **Lukewarm 3★**, **Loved 4–5★**, or any mix. The analysis follows: low stars → problems users have, high stars → what users love, mixed → both side by side. `npm run score -- --stars=4,5` does the same in the terminal. (Data from before this version only knows 1–2★; one Re-check of recent reviews stores the full breakdown.)

## Settings

Edit `src/config.ts`: categories, how many apps get their reviews read, scoring weights, model. `COUNTRY=ca npm run all` scans another store.

## Cost and time

- Apple feeds: free, no key. The script pauses between requests to be polite, so a full run takes roughly 10–15 minutes.
- LLM: sorting is one small call; analyzing 5 apps sends up to ~2,500 reviews. With Claude Sonnet that's well under $2 per analysis; other providers vary. The exact tokens used are printed after each step.

## Limits

- Rating count stands in for demand. Apple doesn't publish downloads.
- Reviews are the most recent few hundred per app, a sample.
- The score shows where to look. Whether a gap is worth building for is still your call.

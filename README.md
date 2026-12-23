# app-gap-scan

Finds App Store categories where **many people use an app but are unhappy with it**, then reads the reviews to find the problem they share.

```
Apple charts → app details → score (code) → reviews → Claude labels → count (code) → report.html
```

Only the labelling step uses a model. Scoring and counting are plain code, so the numbers are exact and repeatable.

## Requirements

- Node.js 18 or newer (`node -v`)
- No npm packages needed
- A Claude API key for the labelling step

## 1. Add your Claude key

Set it in your terminal only. Don't paste it into files or chats.

```bash
export ANTHROPIC_API_KEY="sk-ant-..."     # macOS / Linux
# PowerShell: $env:ANTHROPIC_API_KEY="sk-ant-..."
```

## 2. Check everything works

```bash
npm run doctor
```

Every line should say `OK`. The Apple feeds are public but unofficial, so this check matters. If the category charts fail, the scan falls back to Apple's overall charts automatically (fewer apps per category).

## 3. Run

### In the browser (recommended)

```bash
npm run collect   # once: ~1,000 apps from the App Store charts (free, ~3 min)
npm run ui        # opens http://localhost:4321
```

Start `npm run ui` in the same terminal where you set the key. Then on the page:

1. **Filter.** Set minimum ratings and maximum stars. The chart and table update instantly. Plain code, free.
2. **Sort into jobs.** One Claude call removes companion apps (banks, gyms, visa apps…) and groups real products by the job they do, e.g. "ai chat assistant".
3. **Read the reviews.** Pick a job and its apps (top 5 are pre-selected). Reviews are fetched, Claude tags each one, code counts.
4. **Results.** Problems ranked by how many reviews mention them, and how many of the apps share each one. "Open full report" shows everything.

### In the terminal

| Step | What it does | Uses Claude? |
|---|---|---|
| `npm run collect` | Top free + paid apps per category, plus details | no |
| `npm run score` | Keeps apps with 20K+ ratings and ≤4.0 stars, ranks by gap score | no |
| `npm run classify` | Removes companion apps, groups the top 40 by job | **yes**, one call |
| `npm run analyze` | Reviews for the top job's apps, then labels and counts | **yes** |
| `npm run report` | Rebuilds `report.html` | no |

`npm run analyze -- --job="ai chat assistant"` picks a specific job.

**Gap score** = number of ratings × (5 − stars) ÷ 4. Lots of ratings and low stars both push it up.

## Settings

Edit `src/config.js`: categories, how many apps get their reviews read, scoring weights, model. `COUNTRY=ca npm run all` scans another store.

## Cost and time

- Apple feeds: free, no key. The script pauses between requests to be polite, so a full run takes roughly 10–15 minutes.
- Claude: sorting is one small call; analyzing 5 apps reads up to ~2,500 reviews. Expect well under $2 per analysis. The exact tokens used are printed after each step.

## Limits

- Rating count stands in for demand. Apple doesn't publish downloads.
- Reviews are the most recent few hundred per app, a sample.
- The score shows where to look. Whether a gap is worth building for is still your call.

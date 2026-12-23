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

All at once:

```bash
npm run all
```

Or step by step (each step saves to `data/`, so you can stop and resume):

| Step | What it does | Uses Claude? |
|---|---|---|
| `npm run collect` | Top free + paid apps in each category, plus their details | no |
| `npm run score` | Ranks apps: many ratings × low rating, boosted if paid or not updated in a year | no |
| `npm run reviews` | Recent reviews for the top 10 apps only | no |
| `npm run label` | Builds one problem list per category, then tags every review | **yes** |
| `npm run report` | Counts themes and writes `report.html` | no |

Then open `report.html` in your browser.

## Settings

Edit `src/config.js`: categories, how many apps get their reviews read, scoring weights, model. `COUNTRY=ca npm run all` scans another store.

## Cost and time

- Apple feeds: free, no key. The script pauses between requests to be polite, so a full run takes roughly 10–15 minutes.
- Claude: about 1,000 reviews per run. Expect roughly $1–2 on Sonnet; `npm run label` prints the exact tokens used.

## Limits

- Rating count stands in for demand. Apple doesn't publish downloads.
- Reviews are the most recent few hundred per app, a sample.
- The score shows where to look. Whether a gap is worth building for is still your call.

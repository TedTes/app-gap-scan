# Starwedge

Finds the **wedge** into an app market: niches where many people use an app but are unhappy with it, what exactly they're missing, and whether they'd switch. Then it helps you test that in a week, before you build anything.

(Formerly `app-gap-scan`. The logo is a star with its missing piece: the gap in an app's rating that a newcomer can take.)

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
npm run ui        # opens http://localhost:4321 (Next.js; the first page load compiles for a few seconds)
```

For a faster, production-like local server: `npm run build && npm run start`.

Start `npm run ui` in the same terminal where you set the key. The app is built around **niches**, with a sidebar to move around:

- **Discover** (home): niches ranked by **Opening** score, built live from the apps that pass your **Filters** (the bar at the top). Each row shows the niche's unhappy reviews a month, a 12-month trend, flags and when it was last analyzed. Click one to open it.
- **Niche page**: everything about one niche, in three tabs. **Overview**: the Opening score and its parts, demand, trend, top-grossing, the whole market (or **Find all apps in this niche**), and every app in the niche (apps outside your filters are greyed but can still be ticked). Tick apps, then **Analyze** in the bar at the bottom. **Analysis**: the results of the latest run (or the one picked in History). **History**: every run of the niche; click one to open it. **☆ Watch** and **Brief ↗** sit in the header.
- **New**: apps first released in the last 12 months, ranked by ratings gained per month since launch (see below).
- **Neglected**: apps not updated for a year that people still review (see below).
- **All apps**: every app that passes your filters, as a chart and a list, for exploring single apps.
- **Watchlist**: watched niches, what changed since the last re-check, and new spikes.
- **Settings** (bottom of the sidebar): the model and API key, store country, data checks (recent reviews, top-grossing, niche labels, collecting a new country) and the all-groups report. The status pill at the top right links here.

Under **My niches** the sidebar lists every niche you've analyzed or watched, once each: 👁 marks watched ones and "N new" shows new spiking apps since the last re-check. Links are shareable within your browser (`#niche/pdf%20editor/analysis`), and Back works. Then:

1. **Filter.** The filter reads as a sentence: *[**5 categories**] with **20,000+ ratings** where **60%+ of recent reviews are 1–2★***. Click any highlighted part to change it (categories, including adding new ones, live in the first one). **Settings → Recent reviews → Check** reads recent reviews (free; Apple limits the pace to roughly 5 seconds per app, so about 1–2 hours for 1,000 apps; progress is saved as it goes): for every app with 20+ ratings it reads the latest ~50 reviews and measures the share that are 1–2★. Then set the minimum ratings and the 1–2★ threshold. The chart and list update instantly.
   **History:** every Analyze run is saved in `data/runs/` (niche, apps, date, model, results) and shows up in that niche's **History** tab. The sidebar (☰ on smaller screens; drag its edge to resize, « to collapse it to icons) lists your niches.
   **Fill market:** a group shows the apps in your data that pass the filter. Click **Find all apps in this niche** on a group (or **Find all apps for the top N niches**) to search the App Store for that job, keep the apps that really do it (one small model call) and check their recent reviews. The card then shows the whole market: how many apps, total ratings, the typical app's 1–2★ share, the **best** competitor's share, and any big players (Google, Microsoft, Apple…). Filled groups come first, sorted by how unhappy even the best competitor's users are, weighted by market size.
   **Search:** the box above the list searches all your apps by name or category (`ai` also matches apps tagged as AI from their description). The chart, list and next steps follow the search. To pull in apps that aren't in your data yet, click **+ App Store** next to the box: it adds the matches and checks their recent reviews (free, about a minute). `npm run ai` still does a big one-off AI sweep (~20 AI search terms) from the terminal.
2. **Groups by niche.** The first time, click **Label niches (one time)**: the model reads each app's name and description once, in batches of 80, names its niche (e.g. "tv remote") and marks companion apps (banks, carriers, gyms…). A last pass merges names that mean the same niche. The labels are saved with the apps, so from then on groups are built in plain code and follow your filter live: no re-grouping, no top-40 limit. New apps from a search are labelled as they arrive; others show a **Label N new apps** button. Roughly $1–2 on Sonnet for ~4,000 apps.
3. **Read the reviews.** Pick a job and its apps (top 5 are pre-selected). Reviews are fetched, the model tags each one, code counts.
4. **Results.** Problems ranked by how many reviews mention them, and how many of the apps share each one.

**Why recent 1–2★ share and not average stars?** App Store averages are inflated: among popular apps the median is about 4.75★, because most star ratings come from in-app prompts that happy users tap. Written reviews lean the other way (median ≈ 40% 1–2★), so the default threshold is 60%: clearly worse than typical. You can still switch to "Average stars" on the page.

### In the terminal

| Step | What it does | Uses a model? |
|---|---|---|
| `npm run collect` | Top free + paid apps per category, plus details | no |
| `npm run ai` | Find and tag AI apps (charts, descriptions, App Store search) | no |
| `npm run recent` | Share of 1–2★ in each app's latest ~50 reviews (`-- --force` to redo) | no |
| `npm run grossing` | Which apps are on Apple's top-grossing chart (top 200) of each category | no |
| `npm run watch` | Re-check watched niches (ratings, recent reviews) and record what changed | no |
| `npm run categories -- --add=Travel` | Add a category (`--remove=Finance` to remove; no flag lists them) | no |
| `npm run score` | Keeps apps with 20K+ ratings and 60%+ recent 1–2★, ranks by gap score | no |
| `npm run classify` | Removes companion apps, groups the top 40 by job | **LLM**, one call |
| `npm run analyze` | Reviews for the top job's apps, then labels and counts | **LLM** |
| `npm run report` | Rebuilds `report.html` | no |
| `npm run typecheck` | TypeScript type check | no |

`npm run analyze -- --job="ai chat assistant"` picks a specific job. Add `-- --ai` to `score` or `classify` for AI apps only.

Search terms and AI categories are in `lib/config.ts` (`AI_SEARCH_TERMS`, `AI_CATEGORIES`).

The list is sorted by **unhappy reviews per month** (see below); click Ratings or the share to sort by those instead. (`npm run score` in the terminal still ranks by ratings × unhappy share.)

**Any star range.** In the "where …" part of the filter, pick which stars count (1★ to 5★, any mix): 1–2★ for unhappy users, 3★ for lukewarm, 4–5★ for what users love. The analysis follows: low stars → problems users have, high stars → what users love, mixed → both side by side. `npm run score -- --stars=4,5` does the same in the terminal. (Data from before this version only knows 1–2★; one Re-check of recent reviews stores the full breakdown.)

**Review dates.** An app's latest ~50 reviews can cover 2 days (a big app) or 2 years (a small one). Hover or tap an app name (or a dot on the chart) to see how far back its reviews go. In the "where …" part, **Reviews from** (**All**, **30 d**, **90 d**, **6 mo**, **1 yr**) limits the share to that time, so old, already-fixed complaints don't count. Apps with fewer than 10 reviews in that time are left out. Apps checked before dates were kept show a note with **Check them again** (free).

**Realistic demand.** A high share of bad reviews isn't a market by itself; how many unhappy people there are, and whether they pay, is.
- **1–2★ / mo** (table column): reviews with the chosen stars per month, from each app's checked reviews in the chosen time window. When a busy app's reviews only cover a few days, it's scaled up and marked **~**. Click a column (Ratings, share, / mo) to sort by it.
- **Flags** on each app, with **Only:** chips above the list to keep just those apps:
  - **↑ spiking**: the share of the chosen stars in the last 30 days is 20+ points above the 11 months before (often a bad update or a price change).
  - **abandoned**: no update for 12+ months, but still 5+ reviews in the last 90 days. Users are still there; the developer isn't.
  - **$ #N**: on Apple's top-grossing chart for its category, so users already pay. Check it once in **Settings → Top-grossing → Check**, free, under a minute. New categories are checked automatically.
- **Group cards** show the niche's total unhappy reviews a month, a 12-month trend line of the unhappy share (rising, steady, falling) and how many apps carry each flag.
- **Results** add three panels from the same model call that tags themes (a few more output tokens, no extra calls except two small grouping calls): **Want to switch** (reviews where people left, cancelled or want an alternative), **What they ask for** (feature requests, grouped) and **Who's asking** (what reviewers say they are, grouped). Plus a **reviews per month** chart with the unhappy share. Runs from before this version don't have these panels.

**Best openings.** Groups are sorted by a 0–100 score (switch to "Most unhappy users" above the groups). Hover the score for its parts:
- demand 40%: unhappy reviews a month in the niche (log scale, ~1,000/mo = full marks)
- money 20%: an app on a top-grossing chart (half marks until you've checked top-grossing)
- weak best competitor 25%: the best app's own unhappy share, from the filled market (**Find all apps in this niche**), or the group's lowest
- switching 15%: share of analyzed reviews that want to switch (half marks until the niche is analyzed)
- big players (Google, Microsoft…) in the niche: × 0.7

It's a way to sort, not a verdict. The parts are there so you can disagree with it.

**Deeper check for busy apps.** When an app's latest 50 reviews cover under 90 days, the check reads more pages (up to 200 reviews, `RECENT_MAX_PAGES` in config), so the monthly numbers and trends rest on real dates instead of estimates. It's slower for big apps, but still free.

**Analyze follows the time window.** With **Reviews from: 90 days** (or any window) in the filter, Analyze reads only reviews from that time, so themes, switching and requests match what the filter measured. The groups page says so under the cards.

**Google Play reviews.** Tick **Also read Google Play reviews** under the groups before Analyze. Each app is matched on Google Play by name and developer, and up to 500 of its newest reviews are added (same time window). This uses the unofficial `google-play-scraper` library: it reads Google's public pages and can break when Google changes them. If it fails, Analyze goes on with App Store reviews only. The results line shows how many came from Google Play.

**Growth over time.** Every check saves each app's rating count (`data/history.json`, one entry a week, about six months kept). Once two checks are 14+ days apart, group cards show **Growth: +N ratings/mo**, including big apps the review feed can't show. Nothing to do; it builds up as you use the app.

**Watchlist.** Click ☆ on a group to watch the niche. The Watchlist page lists watched niches with their unhappy reviews a month, the change since the previous re-check (↑/↓) and new spiking apps. **Re-check** refreshes their apps' ratings and recent reviews (free). It says "due" after 7 days. To run it on a schedule without the page open, use `npm run watch`, e.g. weekly with cron: `0 9 * * 1 cd /path/to/starwedge && npm run watch`.

**Other countries.** **Settings → Store country**. Each country keeps its own data (`data/ca/`, `data/gb/`…; the US stays in `data/`). A new country starts empty: click **Collect apps** in Settings. Some gaps are local.

**Reading Discover.** Each niche row says why it ranks where it does: unhappy reviews a month, how unhappy even the best app's reviewers are, top-grossing apps and (once analyzed) how many want to switch. Niches with fewer than 3 apps are marked **weak evidence** and ranked below the rest. Recent reviews are the default measure whenever your data has them. The free top-grossing check runs by itself when it's missing or more than a week old; re-checking all reviews and labelling new apps (paid) stay buttons in Settings.

**Each complaint's recency.** Every problem shows how many of its reviews are from the last 90 days and the date of the newest, so an old complaint that's already been fixed doesn't look current. Quotes are the shortest review with at least 8 words, so they say something.

**What you can act on.** Each problem gets a type when the model names the themes: **Build** (a newcomer can win by building something better), **Pricing** (price, subscriptions, paywalls, ads, lock-in: win by charging differently) or **Table stakes** (crashes, bugs, slowness: must work, but won't win users). Chips above the problems filter by type. For Build and Pricing problems the model also names the **move** (the concrete change, e.g. "one-time price, free export") and its effort (low, medium, high). **What to build first** shows the move, the complaint it fixes and its evidence, and only lists Build and Pricing problems (plus the top requests); table stakes get one "Must also work" line. Runs from before this have no types.

**Other countries in one analysis.** Tick **+ UK, CA, AU** (or US, if you're in another store) in the Analyze bar to read the same apps' reviews in those App Stores too (up to 100 more per app and country, free). The tags show reviews per source, and the problems table gets a **Seen in** column: ✓ marks a problem raised in 2+ places (2+ reviews each), so it's not one market's quirk. The review panel shows where each review is from. (Reddit isn't a source: it closed new API access in 2026.)

**Test tab** (niche page). Turns the latest analysis into a one-week test, before you build anything:
1. **Pitch**: product name, one line, page headline and three benefits, written by the model from the problems you can win on (one small call, about a cent). Edit freely.
2. **Landing page + waitlist**: preview or download a single-file page. Its email form posts to a form service you set (Tally, Formspree…), since the app runs on your computer. Host the file anywhere (Netlify Drop, GitHub Pages).
3. **Apple Search Ads targets**: competitor app names, problem searches and three ad angles, each with Copy. Bidding on competitors' names is allowed; using them in your ad text isn't. You run the ads; the tool only prepares them.
4. **Plan and pass marks**: day-by-day steps, and the budget, taps and sign-ups that count as a pass, set before you start.
5. **Results**: enter spend, taps and sign-ups; the verdict is **Build it** (sign-ups reached), **Adjust the pitch** (taps reached, sign-ups not) or **Drop it** (taps not reached). Saved in `data/tests.json`.

**New apps** (sidebar). Every app first released in the last 12 months, whatever the filters, ranked by ratings gained per month since launch (total ratings ÷ months since release). A new app growing fast means someone just proved the demand; if its 1–2★ share over the last 90 days is high too, you can come in right behind it. It only sees new apps that already reached the charts or searches Starwedge reads; apps under 3 months old are marked **early**, and an old app relaunched under a new listing counts as new.

**Neglected apps** (sidebar; called abandoned in the code and data). Every app not updated for 12+ months that still has 5+ reviews in the last 90 days, whatever the filters: last update, recent reviews, unhappy share, ratings. **Replace** opens its niche with the app ticked for Analyze; **App Store ↗** opens its page, where the developer's contact is, if you'd rather ask to buy it.

**Analyze bar.** On a niche page, the bar at the bottom shows what will be analyzed, the time window, a **+ Google Play reviews** switch and **Analyze**; afterwards the niche opens on the new run. Growth leaves out apps whose rating count Apple reset (a jump of more than half the count in a month).

**On a phone** the app list comes before the chart (**Show chart** below the list), and each page has a one-line tip on how to read it; close it with × and it stays closed.

**Analysis tab.** Tags say what the run used (reviews, time window, stores, stars, date, model). From the top:
- four headline numbers (unhappy share, want to switch, top problem, apps on a top-grossing chart), with ↑/↓ against the previous run of the same niche
- **What to build first**: the top 3 shared problems and top 2 requests
- the themes, with share of reviews and change since the last run (themes are matched by wording, so a few may not line up)
- want to switch / what they ask for / who's asking
- **Where each app falls short**: themes × apps, as the share of each app's reviews; the outlined cell is that app's weakest spot
- reviews per month, then next steps: watch the niche, re-run (with your filter's window, or with Google Play), niche brief

Tap any number, theme, request, reviewer group or app to read the reviews behind it, newest first. On phones and tablets, tapping something that has a hover note shows the note.

**Niche brief.** On results, **Niche brief ↗** opens one clean page for that run: key numbers, what to build first (top problems and requests), the ranked themes, who's asking, reviews per month and the apps. **Save as PDF** to share it or turn it into a post.

## Use it from an agent (MCP)

Starwedge is also an MCP server, so Claude Desktop, Claude Code, Cursor and other agents can use it directly: "find a niche where even the best app is hated, show me why, and write a build plan."

**Tools:** `data_status`, `find_niches`, `new_apps`, `neglected_apps`, `niche_overview`, `latest_analysis`, `get_reviews`. Running locally adds `start_job` (re-check reviews, top-grossing, watched niches, charts), `analyze_niche` and `job_status`, which run on your `npm run ui` like the buttons in the page.

The agent reads the same numbers as the page (both use `lib/engine.ts`) and can read the reviews behind them with its own model, so the read tools need no API key.

**Claude Code:** (replace `/path/to/starwedge` with your folder; run `npm install` there first)

```bash
claude mcp add starwedge -- /path/to/starwedge/node_modules/.bin/tsx /path/to/starwedge/scripts/mcp-stdio.ts
```

**Claude Desktop** (Settings → Developer → Edit config):

```json
{ "mcpServers": { "starwedge": { "command": "/path/to/starwedge/node_modules/.bin/tsx", "args": ["/path/to/starwedge/scripts/mcp-stdio.ts"] } } }
```

**A hosted copy** (see below) serves the read tools at `https://your-domain/mcp` (Streamable HTTP): add it as a custom connector.

## Read API

The same queries over HTTP, for scripts: `GET /api/v1/status`, `/api/v1/niches?windowDays=90&minSharePct=55&categories=Productivity,Utilities&limit=20`, `/api/v1/new`, `/api/v1/neglected?sort=unhappy`, `/api/v1/niche?name=tv%20remote`, `/api/v1/analysis?niche=tv%20remote`, `/api/v1/reviews?niche=tv%20remote&stars=1,2&contains=price`.

## Where data is kept

By default in `data/` (JSON files), as always. Set `DATABASE_URL` to a Postgres database (e.g. a free [Neon](https://neon.tech) database) and everything is kept there instead, in one table (`kv`); nothing else changes. Review re-checks now also keep each app's newest 200 review texts, which `get_reviews` and the read API use. `npm run db:push` copies your local `data/` into the database.

## Host a read-only copy (Vercel + Neon + GitHub Actions)

A public copy anyone can browse (Discover, New, Neglected, niches, saved analyses and their reviews), plus the MCP endpoint. Visitors can't change anything or start jobs, so there are no accounts and no model costs.

1. **Database:** create a Neon Postgres database and copy its connection string. Then copy your data in once: `DATABASE_URL="postgres://…" npm run db:push`.
2. **Vercel:** import the GitHub repo as a new project (no framework). Environment variables: `DATABASE_URL` (the same string) and `PUBLIC=1`. Optional: `COUNTRY` (default `us`), `ADMIN_TOKEN` (allows changes with `Authorization: Bearer <token>`; without it, nothing can change). Vercel detects Next.js (see `vercel.json`); no build settings needed.
3. **Nightly check:** in GitHub, Settings → Secrets and variables → Actions → add `DATABASE_URL`. The workflow in `.github/workflows/nightly.yml` then runs every night: recent reviews for apps not checked in 7 days (up to 5 hours, the rest carry over), top-grossing weekly, the top charts on Sundays, and watched niches. Run it by hand from the Actions tab. (GitHub pauses scheduled workflows after 60 days without commits; re-enable it there.)
4. **Domain:** add yours in Vercel → Domains.

The hosted page caches data for 5 minutes, and the read API and `/mcp` allow 60 requests a minute per visitor.

To host on a single machine instead (a VPS): `npm run build && PUBLIC=1 npx next start -p 4321` behind HTTPS, and `npm run -s cron` from cron every night. With no `DATABASE_URL` it uses `data/` on that machine.

## How the code is organised

- `app/`: the Next.js app. Pages (`/discover`, `/new`, `/neglected`, `/apps`, `/watch`, `/settings`, `/niche/<niche>/<tab>`), the API (`app/api/[...path]`), `/mcp`, `/brief`, `/test-page`, `/report`. Old `/#…` links still work.
- `components/`: the React UI. `store.ts` holds the page's state and actions; `Shell.tsx` the sidebar, filters, job bar and review drawer; `Pages.tsx` and `Niche.tsx` the pages.
- `lib/`: everything else, shared by the app, the scripts and MCP: `engine.ts` (scoring), `api.ts` (read queries), `mcp.ts` (tools), `server-core.ts` (state, jobs, changes), `store.ts` (files or Postgres), and the data pipeline (`apple.ts`, `pipeline.ts`, `label.ts`, …).
- `scripts/`: command-line steps (`cli.ts`), the nightly check (`cron.ts`), `db-push.ts`, the local MCP server (`mcp-stdio.ts`).

## Settings

Edit `lib/config.ts`: categories, how many apps get their reviews read, scoring weights, model. Pick the store country in Settings, or `COUNTRY=ca npm run all` in the terminal.

## Cost and time

- Apple feeds: free, no key. The script pauses between requests to be polite, so a full run takes roughly 10–15 minutes.
- LLM: sorting is one small call; analyzing 5 apps sends up to ~2,500 reviews. With Claude Sonnet that's well under $2 per analysis; other providers vary. The exact tokens used are printed after each step.

## Limits

- Rating count stands in for demand. Apple doesn't publish downloads.
- Reviews are the most recent few hundred per app, a sample.
- The score shows where to look. Whether a gap is worth building for is still your call.

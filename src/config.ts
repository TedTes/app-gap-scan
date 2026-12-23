// Everything you might want to tweak lives here.
export const COUNTRY = process.env.COUNTRY || "us";

// App Store genre ids. Swap or add categories freely.
export const CATEGORIES: Record<string, number> = {
  Productivity: 6007,
  Business: 6000,
  Finance: 6015,
  "Health & Fitness": 6013,
  Utilities: 6002,
};

export const CHART_FEEDS = ["topfreeapplications", "toppaidapplications"] as const;
export const CHART_LIMIT = 100;

// Filter defaults. "Many users" and "clearly unhappy" are hard limits, not a blend.
export const MIN_RATINGS = 20000;
export const SIGNAL = "recent" as const; // "recent" = latest 1–2★ share, "stars" = lifetime average
export const MIN_LOW_SHARE = 0.3;        // recent: at least 30% of latest reviews are 1–2★
export const MAX_STARS = 4.5;            // stars: App Store averages are inflated (median ≈ 4.75)

// Recent-reviews signal: one page (~50 reviews) per app, apps with at least this many ratings.
export const RECENT_MIN_RATINGS = 5000;
export const RECENT_MIN_REVIEWS = 10;    // fewer than this and the share isn't trusted

export const CLASSIFY_TOP = 40;          // how many filtered apps Claude sorts into jobs
export const ANALYZE_MAX = 5;            // apps per job whose reviews get read by default
export const STALE_MONTHS = 12;

// Reviews read per analyzed app.
export const REVIEW_PAGES = 10;          // ~50 reviews per page, max 10 pages

// Claude
export const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-6";
export const LABEL_BATCH = 50;

// Be polite to Apple: pause between requests.
export const DELAY_MS = Number(process.env.DELAY_MS ?? 1200);

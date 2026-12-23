// Everything you might want to tweak lives here.
export const COUNTRY = process.env.COUNTRY || "us";

// App Store genre ids. Swap or add categories freely.
export const CATEGORIES = {
  Productivity: 6007,
  Business: 6000,
  Finance: 6015,
  "Health & Fitness": 6013,
  Utilities: 6002,
};

export const CHART_FEEDS = ["topfreeapplications", "toppaidapplications"];
export const CHART_LIMIT = 100;

// Scoring: which apps look like "many users, unhappy".
export const MIN_RATINGS = 1000;      // ignore tiny apps
export const TOP_CANDIDATES = 10;     // how many apps get their reviews read
export const WEIGHTS = {
  staleMonths: 12, stale: 1.3,        // not updated in 12+ months
  paid: 1.5,                          // people paid and are still unhappy
};

// Reviews
export const REVIEW_PAGES = 10;       // ~50 reviews per page, max 10 pages

// Claude
export const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-6";
export const LABEL_BATCH = 50;

// Be polite to Apple: pause between requests.
export const DELAY_MS = Number(process.env.DELAY_MS ?? 1200);

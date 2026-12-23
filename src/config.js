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

// Filter: "many users" AND "clearly unhappy" are hard limits, not a blend.
export const MIN_RATINGS = 20000;     // only apps lots of people use
export const MAX_STARS = 4.0;         // only apps people are visibly unhappy with
export const CLASSIFY_TOP = 40;       // how many filtered apps Claude sorts into jobs
export const STALE_MONTHS = 12;
export const ANALYZE_MAX = 5;          // apps per job whose reviews get read by default       // flagged as "not updated recently"

// Reviews
export const REVIEW_PAGES = 10;       // ~50 reviews per page, max 10 pages

// Claude
export const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-6";
export const LABEL_BATCH = 50;

// Be polite to Apple: pause between requests.
export const DELAY_MS = Number(process.env.DELAY_MS ?? 1200);

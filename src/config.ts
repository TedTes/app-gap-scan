// Everything you might want to tweak lives here.
// Store country: picked in the data menu (or COUNTRY=ca in the environment). See util.ts.

// All App Store categories you can add in the UI (Apple genre ids). Games and Stickers are left out.
export const ALL_CATEGORIES: Record<string, number> = {
  Books: 6018, Business: 6000, "Developer Tools": 6026, Education: 6017, Entertainment: 6016,
  Finance: 6015, "Food & Drink": 6023, "Graphics & Design": 6027, "Health & Fitness": 6013,
  Lifestyle: 6012, "Magazines & Newspapers": 6021, Medical: 6020, Music: 6011, Navigation: 6010,
  News: 6009, "Photo & Video": 6008, Productivity: 6007, Reference: 6006, Shopping: 6024,
  "Social Networking": 6005, Sports: 6004, Travel: 6003, Utilities: 6002, Weather: 6001,
};

// The categories a fresh scan starts with. The UI saves your own list in data/settings.json.
export const DEFAULT_CATEGORIES = ["Productivity", "Business", "Finance", "Health & Fitness", "Utilities"];

// AI apps: categories where they cluster, and App Store searches that find ones outside the charts.
export const AI_CATEGORIES = ["Productivity", "Photo & Video", "Education", "Graphics & Design", "Utilities", "Business"];
export const AI_SEARCH_TERMS = [
  "ai assistant", "ai chat", "ai chatbot", "ai notes", "ai note taker", "ai meeting notes", "ai writer",
  "ai email", "ai photo editor", "ai headshot", "ai image generator", "ai video", "ai voice",
  "ai translator", "ai tutor", "ai homework", "ai scanner", "ai fitness coach", "ai journal", "ai planner",
];
export const SEARCH_DELAY_MS = Number(process.env.SEARCH_DELAY_MS ?? 3200); // Apple allows ~20 searches/min

export const CHART_FEEDS = ["topfreeapplications", "toppaidapplications"] as const;
export const CHART_LIMIT = 100;
export const GROSSING_LIMIT = 200;        // top-grossing chart depth per category

// Filter defaults. "Many users" and "clearly unhappy" are hard limits, not a blend.
export const MIN_RATINGS = 20000;
export const SIGNAL = "recent" as const; // "recent" = latest 1–2★ share, "stars" = lifetime average
export const MIN_LOW_SHARE = 0.6;        // recent: at least 60% of latest reviews are 1–2★ (median among popular apps ≈ 40%)
export const MAX_STARS = 4.5;            // stars: App Store averages are inflated (median ≈ 4.75)

// Recent-reviews signal: one page (~50 reviews) per app, apps with at least this many ratings.
export const RECENT_MIN_RATINGS = 20; // apps with fewer than RECENT_MIN_REVIEWS recent reviews are still skipped
export const RECENT_MIN_REVIEWS = 10;
// Busy apps: when the latest 50 reviews cover fewer than RECENT_DEEP_DAYS, read more pages
// (up to RECENT_MAX_PAGES × 50 reviews) so monthly rates and trends rest on real dates.
export const RECENT_DEEP_DAYS = 90;
export const RECENT_MAX_PAGES = Number(process.env.RECENT_MAX_PAGES ?? 4);    // fewer than this and the share isn't trusted

export const CLASSIFY_TOP = 40;          // how many filtered apps Claude sorts into jobs
export const ANALYZE_MAX = 5;            // apps per job whose reviews get read by default
export const STALE_MONTHS = 12;

// Reviews read per analyzed app.
export const REVIEW_PAGES = 10;          // ~50 reviews per page, max 10 pages

// LLM: provider and model are picked in the UI (or LLM_PROVIDER / <PROVIDER>_MODEL env vars). See src/llm.ts.
export const LABEL_BATCH = 50;

// Be polite to Apple: pause between requests.
export const DELAY_MS = Number(process.env.DELAY_MS ?? 1200);

// Markets: "Fill market" keeps the top results of an App Store search for a group's job.
export const MARKET_SEARCH_KEEP = 60;
// Developers that are hard to compete with (user lock-in, free bundled apps).
export const BIG_DEVELOPERS = /^(Google|Microsoft|Apple|Meta|Facebook|Instagram|WhatsApp|Amazon|Yahoo|Oath|Adobe|Samsung|Spotify|Netflix|Intuit|PayPal|Snap|ByteDance|TikTok|Tencent|Alibaba|Dropbox|Zoom|Salesforce|Slack|X Corp|Twitter|LinkedIn)\b/i;

// Niches: every app with this many ratings gets its job labelled once (LABEL_NICHE_BATCH apps per model call).
export const NICHE_MIN_RATINGS = 20;
export const LABEL_NICHE_BATCH = 80;

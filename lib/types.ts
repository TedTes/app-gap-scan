export interface App {
  id: string;
  name: string;
  developer: string;
  category: string | null;
  genre: string;
  genreIds: string[];
  price: number;
  rating: number;
  ratingCount: number;
  ratingCurrentVersion: number | null;
  lastUpdate: string | null;
  released: string | null;
  url: string | null;
  /** First ~300 characters of the App Store description. */
  blurb?: string;
  /** "core" = an AI app (name or opening of description), "mentions" = mentions AI somewhere, null = no AI. */
  ai?: "core" | "mentions" | null;
  /** Where the app came from: a top chart or an App Store search. */
  source?: "chart" | "search";
  /** Share of 1–2★ ratings in the latest reviews (filled by the `recent` step). */
  recent?: RecentSignal;
  /** The job it does ("tv remote"), labelled once by the model; same words = same niche. */
  job?: string;
  /** "companion" = gives access to one company's service (bank, carrier…), not a product you'd switch from. */
  kind?: "product" | "companion";
  /** Rank on Apple's top-grossing chart of its category (1 = top), null if not on it; missing if never checked. */
  grossing?: { rank: number; category: string } | null;
  /** The same app on Google Play, found by name and developer; null if not found. */
  play?: { appId: string; title: string } | null;
}

export interface RecentSignal {
  count: number;     // reviews looked at
  low: number;       // how many were 1–2★
  share: number;     // low / count
  /** How many of the latest reviews had 1★, 2★, 3★, 4★, 5★ (index 0 = 1★). Missing in data from older versions. */
  hist?: [number, number, number, number, number];
  /** Each checked review as [date "YYYY-MM-DD", stars], newest first. Missing in data checked before dates were kept. */
  dated?: [string, number][];
  checkedAt: string;
}

/** Which stars the filter looks at, e.g. [1, 2] = unhappy, [4, 5] = loved. */
export type Mood = "unhappy" | "loved" | "mixed";

export type Signal = "recent" | "stars";

export interface FilterOptions {
  minRatings?: number;
  maxRatings?: number | null; // exclusive upper bound; null/undefined = no limit
  signal?: Signal;
  maxStars?: number;      // used when signal = "stars"
  minLowShare?: number;   // used when signal = "recent", 0–1: minimum share of reviews with the chosen stars
  stars?: number[];       // used when signal = "recent": which star ratings count (default [1, 2])
  categories?: string[] | null;
  aiOnly?: boolean;        // only AI apps, across all categories
  query?: string;          // text search across all categories: name, category, "ai" tag
  limit?: number;
}

export interface RankedApp extends App {
  gapScore: number;
  monthsSinceUpdate: number;
  stale: boolean;
}

export interface ClassifiedApp extends Omit<RankedApp, "kind"> {
  kind: "product" | "companion" | "unknown";
  job: string;
}

export interface JobGroup {
  job: string;
  apps: ClassifiedApp[];
  gapScore: number;
}

export interface Review {
  id: string;
  rating: number;
  version: string | null;
  title: string;
  text: string;
  date: string | null;
  /** Where the review is from. Missing = App Store. */
  source?: "app_store" | "play";
  /** App Store country it was written in (e.g. "gb"). */
  country?: string;
}

/** action (problems only): what a newcomer can do about it.
 *  build = a feature or capability to make better; pricing = business model (price, subscription, paywall, ads, lock-in);
 *  table_stakes = basic reliability (crashes, bugs, slowness, login): must work, won't win users by itself. */
export type ThemeAction = "build" | "pricing" | "table_stakes";
export interface Theme {
  id: string; label: string; kind?: "problem" | "praise"; action?: ThemeAction;
  /** For problems a newcomer can win on: the concrete change to make (a few words), and how hard it is. */
  move?: string; effort?: "low" | "medium" | "high";
}

export interface LabelledReview extends Review {
  appId: string; themes: string[];
  /** Says they stopped using it, cancelled, switched, or want an alternative. */
  switch?: boolean;
  /** A feature or change they ask for, in a few words. */
  request?: string | null;
  /** Who they say they are ("nurse", "small business owner"). */
  who?: string | null;
}
export interface PhraseGroup { label: string; ids: string[] }

export interface LabelledGroup {
  runId?: string;
  category: string;
  stars?: number[];
  mood?: Mood;
  /** Only reviews from the last N days were analyzed. Missing = each app's latest reviews. */
  days?: number;
  themes: Theme[];
  tokens: { input: number; output: number };
  reviews: LabelledReview[];
  /** Feature requests and self-described reviewers, grouped by the model. Missing in older runs. */
  requests?: PhraseGroup[];
  who?: PhraseGroup[];
}

export type Log = (message: string) => void;

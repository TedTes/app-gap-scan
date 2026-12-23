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
  /** Share of 1–2★ ratings in the latest reviews (filled by the `recent` step). */
  recent?: RecentSignal;
}

export interface RecentSignal {
  count: number;     // reviews looked at
  low: number;       // how many were 1–2★
  share: number;     // low / count
  checkedAt: string;
}

export type Signal = "recent" | "stars";

export interface FilterOptions {
  minRatings?: number;
  signal?: Signal;
  maxStars?: number;      // used when signal = "stars"
  minLowShare?: number;   // used when signal = "recent", 0–1
  categories?: string[] | null;
  limit?: number;
}

export interface RankedApp extends App {
  gapScore: number;
  monthsSinceUpdate: number;
  stale: boolean;
}

export interface ClassifiedApp extends RankedApp {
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
}

export interface Theme { id: string; label: string }

export interface LabelledReview extends Review { appId: string; themes: string[] }

export interface LabelledGroup {
  category: string;
  themes: Theme[];
  tokens: { input: number; output: number };
  reviews: LabelledReview[];
}

export type Log = (message: string) => void;

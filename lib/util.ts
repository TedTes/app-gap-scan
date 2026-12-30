import fs from "node:fs";
import path from "node:path";
import { store, DATA_ROOT } from "./store.ts";

// Data lives in data/ for the US store and data/<country>/ for others (e.g. data/ca/).
// The chosen country is remembered in data/country.json; COUNTRY=xx in the environment wins.
export const ROOT = DATA_ROOT;
const COUNTRY_FILE = path.join(ROOT, "country.json");
let country = (process.env.COUNTRY || (() => { try { return JSON.parse(fs.readFileSync(COUNTRY_FILE, "utf8")).country; } catch { return ""; } })() || "us").toLowerCase();
/** The store key for a data file of the current country ("apps.json" → "apps.json" or "ca/apps.json"). */
export const dkey = (name: string) => (country === "us" ? name : `${country}/${name}`);
export const getCountry = () => country;
export const dataDir = () => (country === "us" ? ROOT : path.join(ROOT, country));
export function setCountry(c: string): void {
  if (!/^[a-z]{2}$/.test(c)) throw new Error("Bad country code.");
  country = c;
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(COUNTRY_FILE, JSON.stringify({ country: c }));
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Data files go through the store: files in data/ by default, Postgres when DATABASE_URL is set.
export const has = (name: string) => store.has(dkey(name));

export function save(name: string, obj: unknown): void {
  store.set(dkey(name), obj);
}

export function load<T>(name: string): T {
  const v = store.get<T>(dkey(name));
  if (v === undefined) throw new Error(`data/${name} not found. Run the earlier step first.`);
  return v;
}
/** load() that returns a fallback instead of throwing when the file doesn't exist yet. */
export const loadOr = <T>(name: string, fallback: T): T => store.get<T>(dkey(name)) ?? fallback;

export type JSONResult = { ok: true; status: number; json: any } | { ok: false; status: number; error?: string };

export async function getJSON(url: string, { tries = 3 } = {}): Promise<JSONResult> {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "starwedge/1.0" } });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) return { ok: false, status: res.status };
      return { ok: true, status: res.status, json: JSON.parse(await res.text()) };
    } catch (e) {
      if (i === tries) return { ok: false, status: 0, error: String((e as Error).message ?? e) };
      await sleep(1500 * i);
    }
  }
  return { ok: false, status: 0 };
}

export const chunk = <T>(arr: T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

// Cooperative stop: long loops call checkStop() between steps, so a stop never
// leaves a half-written file. The server sets stopFlag.requested from the UI.
export const stopFlag = { requested: false };
export class StopError extends Error { constructor() { super("Stopped"); this.name = "StopError"; } }
export function checkStop(): void { if (stopFlag.requested) throw new StopError(); }

// Google Play reviews for App Store apps, through the unofficial google-play-scraper library.
// It reads Google's public pages, so it can break when Google changes them; Analyze then goes on
// with App Store reviews only.
import type { App, Review } from "./types.ts";
import { getCountry, sleep, checkStop } from "./util.ts";
import { DELAY_MS } from "./config.ts";

type Gplay = typeof import("google-play-scraper").default;
let lib: Gplay | null = null;
async function gplay(): Promise<Gplay> {
  lib ??= (await import("google-play-scraper")).default;
  return lib;
}

// "Acme, Inc." and "ACME Inc" are the same developer.
const norm = (s: string) => (s || "").toLowerCase().replace(/\b(inc|llc|ltd|limited|gmbh|co|corp|corporation|s\.?a|pty|plc)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
const firstWords = (s: string) => norm((s || "").split(/[:\-–|]/)[0]);

/** Find the same app on Google Play: same developer, and a name that starts the same way. */
export async function findPlayApp(app: Pick<App, "name" | "developer">): Promise<{ appId: string; title: string } | null> {
  const g = await gplay();
  const results = await g.search({ term: app.name.split(/[:\-–|]/)[0].trim(), num: 10, country: getCountry(), lang: "en" });
  const dev = norm(app.developer), name = firstWords(app.name);
  const hit = results.find((r) => norm(r.developer) === dev && (firstWords(r.title).startsWith(name.slice(0, 6)) || name.startsWith(firstWords(r.title).slice(0, 6))))
    ?? results.find((r) => norm(r.developer) === dev);
  return hit ? { appId: hit.appId, title: hit.title } : null;
}

/** Newest Google Play reviews (up to `max`), optionally only from the last `days`. */
export async function playReviews(appId: string, { max = 500, days }: { max?: number; days?: number } = {}): Promise<Review[]> {
  checkStop();
  const g = await gplay();
  const res = await g.reviews({ appId, sort: (g.sort as unknown as { NEWEST: number }).NEWEST as never, num: max, country: getCountry(), lang: "en" });
  await sleep(DELAY_MS);
  const cut = days ? Date.now() - days * 864e5 : 0;
  return (res.data || [])
    .filter((r) => r.text && (!cut || Date.parse(String(r.date)) >= cut))
    .map((r) => ({
      id: "play:" + r.id, rating: Number(r.score), version: r.version ?? null, title: "",
      text: String(r.text), date: new Date(r.date).toISOString(), source: "play" as const,
    }));
}

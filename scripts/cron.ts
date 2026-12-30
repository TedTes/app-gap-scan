// The scheduled data check (nightly on GitHub Actions, or cron on any machine): npm run -s cron
// Keeps the data fresh without the page open. With DATABASE_URL set it updates the hosted database.
//   - Sundays: refresh the top charts (new apps arrive this way)
//   - weekly: top-grossing charts
//   - every run: recent reviews for apps not checked in 7 days, until the time budget runs out
//     (CRON_MINUTES, default 300); the rest carry over to the next run
//   - watched niches
import { store } from "../lib/store.ts";
import * as pipeline from "../lib/pipeline.ts";
import { watchCheck, loadWatch } from "../lib/watch.ts";
import { stopFlag, StopError, loadOr } from "../lib/util.ts";

const log = (m: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const minutes = Number(process.env.CRON_MINUTES || 300);
const deadline = Date.now() + minutes * 60000;
const timer = setTimeout(() => { stopFlag.requested = true; log("Time budget reached: stopping after the current app."); }, minutes * 60000);
const step = async (name: string, fn: () => Promise<unknown>) => {
  if (Date.now() > deadline) return;
  stopFlag.requested = false;
  log(`— ${name}`);
  try { await fn(); } catch (e) { if (e instanceof StopError) log("stopped (progress saved)"); else log(`failed: ${(e as Error).message}`); }
  await store.flush();
};

await store.init();
log(`Store: ${store.kind}. Budget: ${minutes} min.`);
if (new Date().getUTCDay() === 0 || !loadOr<unknown[]>("apps.json", []).length) await step("Top charts", () => pipeline.collect(log));
const g = loadOr<{ grossingAt?: string }>("settings.json", {}).grossingAt;
if (!g || Date.now() - Date.parse(g) > 6.5 * 864e5) await step("Top-grossing", () => pipeline.grossing(log));
await step("Recent reviews", () => pipeline.recent({}, log));
if (loadWatch().niches.length) await step("Watched niches", () => watchCheck(log));
clearTimeout(timer);
await store.flush();
log("Done.");
process.exit(0);

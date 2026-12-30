// Test kits: for a niche you've analyzed, everything to check in a week whether people would switch:
// a pitch, a landing page with a waitlist, Apple Search Ads targets, a plan with pass marks, and a verdict.
// One small model call writes the words; the rest is code. data/tests.json, keyed by niche.
import type { App, LabelledGroup, Log } from "./types.ts";
import { askJSON } from "./llm.ts";
import { has, load, save } from "./util.ts";
import { countThemes, extras } from "./report.ts";

export interface TestKit {
  job: string; runId: string | null; createdAt: string;
  name: string; pitch: string; headline: string; subhead: string; bullets: string[];
  adAngles: string[]; keywords: { competitors: string[]; problems: string[] };
  formUrl: string;
  pass: { budget: number; taps: number; signups: number };
  results: { spend: number; taps: number; signups: number; at: string } | null;
}

export const loadTests = (): Record<string, TestKit> => (has("tests.json") ? load("tests.json") : {});
const short = (n: string) => n.split(/[:\-–|]/)[0].trim();

export async function generateKit(job: string, run: LabelledGroup & { runId?: string }, apps: App[], log: Log = console.log): Promise<TestKit> {
  const themes = countThemes(run).filter((t) => t.kind !== "praise");
  const winOn = themes.filter((t) => t.action !== "table_stakes").slice(0, 4);
  const stakes = themes.filter((t) => t.action === "table_stakes").slice(0, 2);
  const x = extras(run);
  const ids = [...new Set(run.reviews.map((r) => r.appId))];
  const competitors = ids.map((id) => apps.find((a) => a.id === id)?.name).filter(Boolean).map((n) => short(n!));
  const system =
    "You write a test landing page for a NEW app that competes in a niche, based on what reviewers of the current apps complain about. " +
    "Be concrete and plain; no hype words (revolutionary, seamless, unleash, game-changer). Never name a competitor in the copy. " +
    "Return JSON only: {\"name\":\"a short placeholder product name\",\"pitch\":\"one line, max 14 words\",\"headline\":\"max 8 words\",\"subhead\":\"max 22 words\"," +
    "\"bullets\":[\"3 benefits, each max 10 words, each answering one complaint\"],\"adAngles\":[\"3 Search Ads lines, each max 8 words\"],\"problemKeywords\":[\"6-10 short search terms people would type, from the complaints\"]}";
  const user = JSON.stringify({
    niche: job,
    complaints_to_win_on: winOn.map((t) => ({ problem: t.label, type: t.action, reviews: t.reviews })),
    must_also_work: stakes.map((t) => t.label),
    feature_requests: (x.requests || []).slice(0, 4).map((r) => r.label),
    who_is_asking: (x.who || []).slice(0, 3).map((w) => w.label),
  });
  const { data } = await askJSON<{ name: string; pitch: string; headline: string; subhead: string; bullets: string[]; adAngles: string[]; problemKeywords: string[] }>(system, user);
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const list = (v: unknown, k: number, n: number) => (Array.isArray(v) ? v.map((s) => str(s, n)).filter(Boolean).slice(0, k) : []);
  const prev = loadTests()[job];
  const kit: TestKit = {
    job, runId: run.runId ?? null, createdAt: new Date().toISOString(),
    name: str(data?.name, 40) || "Your app", pitch: str(data?.pitch, 140), headline: str(data?.headline, 80), subhead: str(data?.subhead, 200),
    bullets: list(data?.bullets, 3, 90), adAngles: list(data?.adAngles, 3, 70),
    keywords: { competitors, problems: list(data?.problemKeywords, 10, 40) },
    formUrl: prev?.formUrl ?? "",
    pass: prev?.pass ?? { budget: 100, taps: 300, signups: 20 },
    results: null,
  };
  saveKit(kit);
  log(`test kit written for ${job}: “${kit.pitch}”`);
  return kit;
}

export function saveKit(kit: TestKit): void {
  const all = loadTests();
  all[kit.job] = kit;
  save("tests.json", all);
}

/** Edits from the page: only the fields a person can change. */
export function updateKit(job: string, patch: Partial<TestKit>): TestKit {
  const kit = loadTests()[job];
  if (!kit) throw new Error("No test kit for this niche yet.");
  const s = (v: unknown, n: number, d: string) => (typeof v === "string" ? v.slice(0, n) : d);
  const num = (v: unknown, d: number) => (Number.isFinite(+v!) && +v! >= 0 ? Math.round(+v! * 100) / 100 : d);
  if (patch.name !== undefined) kit.name = s(patch.name, 40, kit.name);
  if (patch.pitch !== undefined) kit.pitch = s(patch.pitch, 140, kit.pitch);
  if (patch.headline !== undefined) kit.headline = s(patch.headline, 80, kit.headline);
  if (patch.subhead !== undefined) kit.subhead = s(patch.subhead, 200, kit.subhead);
  if (Array.isArray(patch.bullets)) kit.bullets = patch.bullets.map((b) => s(b, 90, "")).filter(Boolean).slice(0, 3);
  if (patch.formUrl !== undefined) {
    const u = s(patch.formUrl, 300, "").trim();
    if (u && !/^https:\/\/[^\s"'<>]+$/.test(u)) throw new Error("The form address must start with https://");
    kit.formUrl = u;
  }
  if (patch.pass) kit.pass = { budget: num(patch.pass.budget, kit.pass.budget), taps: num(patch.pass.taps, kit.pass.taps), signups: num(patch.pass.signups, kit.pass.signups) };
  if (patch.results === null) kit.results = null;
  else if (patch.results) kit.results = { spend: num(patch.results.spend, 0), taps: num(patch.results.taps, 0), signups: num(patch.results.signups, 0), at: new Date().toISOString() };
  saveKit(kit);
  return kit;
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The landing page: one self-contained file, a waitlist form that posts to the address you set. */
export function landingPage(kit: TestKit): string {
  const form = kit.formUrl
    ? `<form method="post" action="${esc(kit.formUrl)}"><input type="email" name="email" required placeholder="you@example.com" aria-label="Email"><button>Join the waitlist</button></form>`
    : `<form onsubmit="event.preventDefault();this.querySelector('p').hidden=false"><input type="email" required placeholder="you@example.com" aria-label="Email"><button>Join the waitlist</button><p hidden class="warn">Preview only: set a form address in the Test tab before you publish.</p></form>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(kit.name)}: ${esc(kit.headline)}</title><meta name="description" content="${esc(kit.pitch)}">
<style>
*{box-sizing:border-box}body{margin:0;font:17px/1.55 -apple-system,BlinkMacSystemFont,"Inter","Segoe UI",system-ui,sans-serif;color:#18181b;background:#fff}
.wrap{max-width:720px;margin:0 auto;padding:56px 24px 72px}
.brand{font-weight:700;letter-spacing:-.01em;margin-bottom:56px}
h1{font-size:44px;line-height:1.08;letter-spacing:-.03em;margin:0 0 16px}
.sub{font-size:20px;color:#52525b;margin:0 0 28px}
form{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px}
input{flex:1 1 240px;font:inherit;padding:13px 14px;border:1px solid #d4d4d8;border-radius:10px}
button{font:inherit;font-weight:600;padding:13px 20px;border:0;border-radius:10px;background:#18181b;color:#fff;cursor:pointer}
.small{font-size:14px;color:#71717a;margin:0 0 48px}.warn{flex-basis:100%;font-size:14px;color:#9a3412;margin:4px 0 0}
ul{list-style:none;padding:0;margin:0;display:grid;gap:14px}
li{display:flex;gap:12px;align-items:flex-start;padding:16px 18px;border:1px solid #e4e4e7;border-radius:12px}
li:before{content:"✓";flex:none;width:24px;height:24px;border-radius:50%;background:#fdebe1;color:#c2410c;display:grid;place-items:center;font-size:14px;font-weight:700}
footer{margin-top:56px;font-size:13px;color:#a1a1aa}
@media(max-width:560px){h1{font-size:34px}.sub{font-size:18px}.wrap{padding-top:36px}}
</style></head><body><div class="wrap">
<div class="brand">${esc(kit.name)}</div>
<h1>${esc(kit.headline)}</h1><p class="sub">${esc(kit.subhead)}</p>
${form}<p class="small">Early access. No spam; one email when it's ready.</p>
<ul>${kit.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
<footer>${esc(kit.name)} · coming soon</footer>
</div></body></html>`;
}

/** Verdict from results against the pass marks set before the test. */
export function verdict(kit: TestKit): { call: "build" | "adjust" | "drop"; why: string } | null {
  const r = kit.results, p = kit.pass;
  if (!r) return null;
  if (r.signups >= p.signups) return { call: "build", why: `${r.signups} sign-ups (target ${p.signups}) for $${r.spend}.` };
  if (r.taps >= p.taps) return { call: "adjust", why: `People tapped (${r.taps}, target ${p.taps}) but didn't sign up (${r.signups} of ${p.signups}): the page or pitch didn't convince. Change the pitch and re-run.` };
  return { call: "drop", why: `Too few taps (${r.taps}, target ${p.taps}): the ad angles didn't land, or the demand isn't there. Try one more angle, or move on.` };
}

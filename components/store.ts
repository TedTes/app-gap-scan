"use client";
// The page's state and actions in one place (ported from the original single-file page).
// Components read it with useStore(); any change calls bump() and everything re-renders from the new state.
import { useSyncExternalStore } from "react";
import * as Engine from "@/lib/engine.ts";

export const E: any = Engine; // the shared scoring (same code as the server, API and MCP)

// ---------- small helpers ----------
export const fmt = (n: number) => Number(n).toLocaleString();
export const pct = (x: number | null | undefined) => (x == null ? "–" : Math.round(x * 100) + "%");
export const fmtK = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n));
export const ago = (iso: string) => { const h = Math.round((Date.now() - +new Date(iso)) / 36e5); return h < 1 ? "just now" : h < 24 ? h + "h ago" : Math.round(h / 24) + "d ago"; };
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const whenShort = (iso: string) => {
  const d = new Date(iso), now = new Date(), t = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const days = Math.floor((+new Date(now.toDateString()) - +new Date(d.toDateString())) / 864e5);
  return days === 0 ? `Today, ${t}` : days === 1 ? `Yesterday, ${t}` : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + `, ${t}`;
};
export const shortName = (n: string) => n.split(/[:\-–|]/)[0].trim();
// A niche gets its own soft colour and two-letter mark, the same every time.
export function nicheStyle(job: string) {
  let h = 0; for (const c of job) h = (h * 31 + c.charCodeAt(0)) % 360;
  const words = job.split(/\s+/);
  const mark = (words.length > 1 ? words[0][0] + words[1][0] : job.slice(0, 2)).toUpperCase();
  return { mark, style: { background: `hsl(${h} 70% 93%)`, color: `hsl(${h} 45% 34%)` } };
}
// Ratings ranges: [from, to) — the last has no upper limit. The filter is one or more neighbouring ranges.
export const BANDS: [number, number | null][] = [[0, 100], [100, 500], [500, 1000], [1000, 5000], [5000, 10000], [10000, 50000], [50000, 100000],
  [100000, 500000], [500000, 1000000], [1000000, null]];
const BANDS_VERSION = 2;
const bandOf = (n: number) => Math.max(0, BANDS.findIndex(([a, b]) => n >= a && (b == null || n < b)));
export const WINDOWS = [30, 90, 180, 365];
export const COUNTRIES = [["us", "United States"], ["ca", "Canada"], ["gb", "United Kingdom"], ["au", "Australia"], ["in", "India"], ["de", "Germany"], ["fr", "France"], ["es", "Spain"], ["it", "Italy"], ["nl", "Netherlands"], ["br", "Brazil"], ["mx", "Mexico"], ["jp", "Japan"]];
export const ABROAD = ["us", "gb", "ca", "au"];
export const srcName = (k: string) => (k === "play" ? "Google Play" : k === "store" ? "App Store" : k === "gb" ? "UK" : k.toUpperCase());
export const ACTIONS: Record<string, { label: string; tip: string }> = {
  build: { label: "Build", tip: "A newcomer can win here by building something better: a feature, accuracy, a faster task" },
  pricing: { label: "Pricing", tip: "About price, subscriptions, paywalls, ads or lock-in: win by charging differently" },
  table_stakes: { label: "Table stakes", tip: "Basic reliability (crashes, bugs, slowness): must work, but won't win users by itself" },
};
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// ---------- state ----------
export type Tab = "discover" | "filter" | "niche" | "new" | "abandoned" | "watch" | "settings";
export const st = {
  S: null as any,
  tab: "discover" as Tab,
  nicheJob: null as string | null, nicheSec: "overview", viewRun: null as any, viewRunId: null as string | null,
  // filters
  signal: null as null | "recent" | "stars", bandLo: 3, bandHi: 6, minLow: 0.6, maxStars: 4.2, stars: [1, 2] as number[], win: 0, query: "", newQ: "", abQ: "",
  cats: new Set<string>(), onlyFlags: new Set<string>(), sortBy: "rate", groupSort: "open", showAllGroups: false,
  // niche page
  chosen: null as string | null, picked: new Set<string>(), actFilter: "all",
  // lists
  newSort: "pace", abSort: "recent",
  // jobs
  busy: null as string | null, progressText: "", progress: null as number | null, failedStep: null as string | null, flashText: "",
  jobName: "Log", jobLog: "", logOpen: false,
  // options
  withPlay: false, withAbroad: false, howSeen: {} as Record<string, 1>,
  // evidence drawer
  ev: null as null | { title: string; sub: string; reviews: any[] | null },
  autoTried: false, attachTried: false,
  drawer: false, // phones: the sidebar opened over the page
};
let version = 0;
const subs = new Set<() => void>();
export function bump() { version++; derived = null; subs.forEach((f) => f()); }
export function useStore() {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version, () => version);
  return st;
}
let navigate: (path: string, replace?: boolean) => void = () => {};
export const setNavigate = (f: typeof navigate) => (navigate = f);

// ---------- filters and scoring ----------
export const ctx = (s = st.stars) => ({ stars: s, win: st.win });
export const starLabel = (s = st.stars) => { const v = [...s].sort(); return v.length > 1 && v.at(-1)! - v[0] === v.length - 1 ? `${v[0]}–${v.at(-1)}★` : v.map((x) => x + "★").join(","); };
export const moodOf = (s = st.stars) => (s.every((x) => x <= 2) ? "unhappy" : s.every((x) => x >= 4) ? "loved" : "mixed");
export const isLowOnly = (s = st.stars) => s.length === 2 && s.includes(1) && s.includes(2);
export const unhappyWord = () => (st.stars.every((x) => x <= 2) ? "unhappy" : st.stars.every((x) => x >= 4) ? "happy" : starLabel());
export const share = (a: any, s = st.stars) => E.share(a, ctx(s));
export const perMonth = (a: any, s = st.stars) => E.perMonth(a, ctx(s));
export const spike = (a: any, s = st.stars) => E.spike(a, ctx(s));
export const abandoned = (a: any) => E.abandoned(a);
export const share90 = (a: any) => E.share90(a, ctx());
export const monthlyShare = (apps: any[], s = st.stars) => E.monthlyShare(apps, ctx(s));
export const rateText = (r: any) => (r == null ? "–" : r.v > 0 && r.v < 1 ? "<1" : fmt(Math.round(r.v)));
export const winText = () => (({ 30: "30 days", 90: "90 days", 180: "6 months", 365: "year" } as any)[st.win]);
export const winShort = () => (({ 30: "30d", 90: "90d", 180: "6mo", 365: "1y" } as any)[st.win]);
const dayFmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
export const spanText = ([a, b]: [string, string]) => `${dayFmt(a)} – ${dayFmt(b)}`;
export const spanTip = (a: any) => (a.span ? `${a.n} reviews from ${spanText(a.span)}` : a.low != null ? "Checked before review dates were kept" : "");
export const FLAGS = [
  { id: "spike", label: "Spiking", test: (a: any) => !!spike(a), tip: "Share of the chosen stars jumped 20+ points in the last 30 days" },
  { id: "aband", label: "Neglected", test: (a: any) => !!abandoned(a), tip: "No update in 12+ months, still reviewed" },
  { id: "gross", label: "Top-grossing", test: (a: any) => a.gross > 0, tip: "On Apple's top-grossing chart for its category" },
];
export function opts() {
  return { signal: st.signal, minRatings: BANDS[st.bandLo][0], maxRatings: BANDS[st.bandHi][1], maxStars: st.maxStars, minLowShare: st.minLow, query: st.query.trim(), stars: [...st.stars] };
}
const words = () => st.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
export const matchesQ = (a: any, ws: string[]) => { const hay = `${a.name} ${a.category || ""}`; return ws.every((w) => (w === "ai" && a.ai) || (w.length <= 2 ? new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(hay) : hay.toLowerCase().includes(w))); };
export const inScope = (a: any) => { const ws = words(); return ws.length ? matchesQ(a, ws) : st.cats.has(a.category); };
export const gap = (a: any) => E.gap(a, ctx(), st.signal);
export const scoreData = () => ({ markets: st.S.markets, grossingAt: st.S.grossing.at, runs: st.S.runs, apps: st.S.apps });
export function openTip(o: any) {
  return [`Demand ${Math.round(o.demand * 100)}: ≈ ${rateText({ v: o.rate })} ${starLabel()} reviews/mo`,
    `Money ${Math.round(o.money * 100)}: ${o.money === 1 ? "on a top-grossing chart" : st.S.grossing.at ? "no app on a top-grossing chart" : "top-grossing not checked yet"}`,
    `Weak best competitor ${Math.round(o.weak * 100)}: ${o.bestShare == null ? "unknown" : `best app${o.bestName ? ` (${o.bestName})` : ""} has ${pct(o.bestShare)} ${starLabel()}${o.fromMarket ? "" : " (among the apps collected; find all apps for the full market)"}`}`,
    `Switching ${Math.round(o.sw * 100)}: ${o.switching != null ? `${pct(o.switching)} of analyzed reviews want to switch` : "not analyzed yet"}`,
    ...(o.big < 1 ? ["× 0.7: big players in this niche"] : [])].join("\n");
}
export const openings = (g: any) => { const o = E.opening(g, scoreData(), ctx()); return { ...o, tip: openTip(o) }; };
export function reasonLine(g: any) {
  const o = g.open, bits: string[] = [];
  bits.push(`≈ ${rateText({ v: o.rate })} ${unhappyWord()} reviews/mo`);
  if (o.bestShare != null) bits.push(`best app ${pct(o.bestShare)} ${starLabel()}`);
  if (o.grossN) bits.push(`${o.grossN} on a top-grossing chart`);
  if (o.switching != null) bits.push(`${pct(o.switching)} want to switch`);
  return bits.join(" · ");
}

// Everything that follows from the data and the filters, computed once per change.
let derived: any = null;
export function derive() {
  if (derived) return derived;
  const S = st.S, o = opts();
  const flt = { signal: st.signal, minRatings: o.minRatings, maxRatings: o.maxRatings, minShare: o.minLowShare, maxStars: o.maxStars };
  const passAll = S.apps.filter((a: any) => E.passes(a, flt, ctx(), inScope));
  const rateOf = (a: any) => perMonth(a)?.v ?? -1;
  const key = ({ ratings: (a: any) => a.ratingCount, share: (a: any) => share(a) ?? -1, rate: rateOf, score: (a: any) => a.gap } as any)[st.signal === "recent" ? st.sortBy : "score"];
  const pass = passAll.filter((a: any) => st.signal !== "recent" || FLAGS.every((f) => !st.onlyFlags.has(f.id) || f.test(a)))
    .map((a: any) => ({ ...a, gap: gap(a) })).sort((a: any, b: any) => key(b) - key(a) || b.gap - a.gap);
  const G = E.groups(pass, scoreData(), ctx(), st.groupSort, (a: any) => a.gap);
  for (const g of G.groups) g.open = { ...g.open, tip: openTip(g.open) };
  const inRange = S.apps.filter((a: any) => inScope(a) && a.ratingCount >= o.minRatings && (o.maxRatings == null || a.ratingCount < o.maxRatings) && a.rating > 0);
  derived = { passAll, pass, groups: G.groups, companions: G.companions, unlabelled: G.unlabelled, inRange, passIds: new Set(pass.map((a: any) => a.id)) };
  return derived;
}
// Apps checked before review dates were kept (in scope and range): a time window leaves them out.
export function undated() {
  const o = opts();
  return st.S.apps.filter((a: any) => a.low != null && !a.rv && inScope(a) && a.ratingCount >= o.minRatings && (o.maxRatings == null || a.ratingCount < o.maxRatings)).map((a: any) => a.id);
}
export const newApps = () => st.S.apps.filter(E.isNew);
// The niche's apps: every app labelled with it, plus its filled market; marked when they pass the filters.
export function nicheApps(job: string) {
  const ids = new Set(st.S.markets?.[job]?.ids || []), passing = derive().passIds;
  return st.S.apps.filter((a: any) => a.kind !== "companion" && (a.job === job || ids.has(a.id)))
    .map((a: any) => ({ ...a, pass: passing.has(a.id) }))
    .sort((a: any, b: any) => (b.pass - a.pass) || ((perMonth(b)?.v ?? -1) - (perMonth(a)?.v ?? -1)) || b.ratingCount - a.ratingCount);
}
export function nicheGroup(job: string) {
  const g = derive().groups.find((x: any) => x.job === job);
  if (g) return g;
  const apps = nicheApps(job);
  return { job, apps, gapScore: 0, open: openings({ job, apps }) };
}
export const curRun = () => (st.tab === "niche" ? st.viewRun : null);
export const abroad = () => (st.withAbroad ? ABROAD.filter((c) => c !== st.S.country) : []);

// ---------- navigation ----------
export function pathFor(tab: Tab, o: { job?: string; sec?: string; runId?: string | null } = {}) {
  if (tab === "niche") {
    const job = o.job ?? st.nicheJob ?? "", sec = o.sec ?? st.nicheSec, run = o.runId !== undefined ? o.runId : st.viewRunId;
    return `/niche/${encodeURIComponent(job)}/${sec}${sec === "analysis" && run ? "/" + encodeURIComponent(run) : ""}`;
  }
  return "/" + ({ discover: "discover", filter: "apps", new: "new", abandoned: "neglected", watch: "watch", settings: "settings" } as any)[tab];
}
export function show(tab: Tab, o: { job?: string; sec?: string; runId?: string | null; keepScroll?: boolean } = {}) {
  navigate(pathFor(tab, o));
  if (!o.keepScroll) window.scrollTo({ top: 0 });
}
export const openNiche = (job: string, sec = "overview", runId?: string | null) => show("niche", { job, sec, runId: runId ?? null });
// Called by the route pages: what the URL says becomes the state.
export function enterRoute(tab: Tab, o: { job?: string; sec?: string; runId?: string | null } = {}) {
  st.tab = tab;
  if (tab === "niche" && o.job) {
    if (o.job !== st.nicheJob) { st.nicheJob = o.job; st.viewRunId = null; st.viewRun = null; }
    st.nicheSec = o.sec || "overview";
    st.viewRunId = o.runId ?? (st.nicheSec === "analysis" ? st.viewRunId : st.viewRunId);
    if (o.runId !== undefined) st.viewRunId = o.runId;
  }
  if (typeof document !== "undefined") document.body.dataset.tab = tab;
  bump();
  if (st.S && tab === "niche") void enterNiche();
}
async function enterNiche() {
  const job = st.nicheJob!;
  if (st.chosen !== job) {
    st.chosen = job;
    st.picked = new Set(nicheApps(job).filter((a: any) => a.pass).slice(0, st.S.defaults.analyzeMax).map((a: any) => a.id));
  }
  const runs = (st.S.runs || []).filter((r: any) => r.job === job);
  const want = st.viewRunId || runs[0]?.id || null, cur = (st.S.results || [])[0];
  if (!want) st.viewRun = null;
  else if (cur?.runId === want) st.viewRun = cur;
  else if (st.viewRun?.runId !== want) {
    st.viewRun = { loading: true, runId: want }; bump();
    try { const r = await fetch("/api/run?id=" + encodeURIComponent(want)); st.viewRun = r.ok ? await r.json() : null; } catch { st.viewRun = null; }
  }
  bump();
}

// ---------- loading ----------
export async function load() {
  const S = await (await fetch("/api/state")).json();
  st.S = S;
  if (typeof document !== "undefined") document.body.classList.toggle("ro", !!S.readOnly);
  if (!st.signal) {
    st.signal = S.defaults.signal; st.maxStars = S.defaults.maxStars; st.minLow = S.defaults.minLowShare;
    // The filter is remembered between visits (this browser only), with the original page's keys.
    try {
      const saved = JSON.parse(ls.get("gapscan.filter") || "null");
      if (saved) {
        if (saved.signal) st.signal = saved.signal;
        if (saved.bandsV === BANDS_VERSION && Number.isInteger(saved.bandLo) && Number.isInteger(saved.bandHi)) { st.bandLo = saved.bandLo; st.bandHi = saved.bandHi; }
        else if (saved.minRatings) { st.bandLo = bandOf(saved.minRatings); st.bandHi = BANDS.length - 1; }
        if (saved.maxStars) st.maxStars = +saved.maxStars;
        if (saved.minLowShare) st.minLow = +saved.minLowShare;
        if (Array.isArray(saved.stars) && saved.stars.length) st.stars = saved.stars;
        if (saved.query) st.query = saved.query;
        if (WINDOWS.includes(saved.win)) st.win = saved.win;
      }
    } catch { /* ignore */ }
    st.groupSort = "open"; // Discover always ranks by the Opening score
    st.withPlay = ls.get("gapscan.play") === "1"; st.withAbroad = ls.get("gapscan.abroad") === "1";
    try { st.howSeen = JSON.parse(ls.get("gapscan.howto") || "{}"); } catch { /* ignore */ }
  }
  st.cats = new Set(S.categories);
  // Recent reviews are the default whenever they exist; a browser saved on average stars is moved over once.
  if (S.recent.checked && st.signal === "stars" && !ls.get("gapscan.sigv2")) { st.signal = "recent"; ls.set("gapscan.sigv2", "1"); }
  if (st.signal === "recent" && !S.recent.checked) st.signal = "stars";
  bump();
  if (st.tab === "niche") await enterNiche();
  await attachRunning();
  void autoMaintain();
}
export function saveFilter() {
  const o = opts();
  ls.set("gapscan.filter", JSON.stringify({ signal: o.signal, bandsV: BANDS_VERSION, bandLo: st.bandLo, bandHi: st.bandHi, maxStars: o.maxStars, minLowShare: o.minLowShare, stars: o.stars, query: o.query, win: st.win }));
}
// Any filter change: remember it and redraw.
export function changed() { saveFilter(); bump(); }
export const setOption = (k: "groupSort" | "withPlay" | "withAbroad", v: any) => {
  (st as any)[k] = v;
  ls.set(k === "groupSort" ? "gapscan.groupSort" : k === "withPlay" ? "gapscan.play" : "gapscan.abroad", k === "groupSort" ? v : v ? "1" : "0");
  bump();
};
export const hideTip = (k: string) => { st.howSeen[k] = 1; ls.set("gapscan.howto", JSON.stringify(st.howSeen)); bump(); };

// ---------- jobs ----------
const post = (path: string, body: unknown = {}) => fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
export async function run(path: string | null, payload: unknown, { step = st.tab as string, then = null as null | string | (() => void) } = {}) {
  if (st.S?.readOnly && path) return; // read-only copy: nothing to start
  st.busy = step; st.failedStep = null; st.progressText = "Starting…"; st.progress = null; st.jobLog = "Starting…"; bump();
  const t0 = Date.now();
  // path null = follow a job that's already running (started elsewhere, or before a reload).
  if (path) await post(path, payload);
  let j: any, lastCount: string | null = null, lastRefresh = 0;
  for (;;) {
    await new Promise((r) => setTimeout(r, 700));
    j = await (await fetch("/api/job")).json();
    st.jobName = j.name || "Log"; st.jobLog = j.log.join("\n");
    const line = [...j.log].reverse().find((l: string) => /(\d+)\/(\d+)/.test(l)) || "";
    const m = line.match(/(\d+)\/(\d+)/);
    // Say what is being counted, not just the numbers.
    const what = /^labelled/.test(line) ? (/review/i.test(j.name || "") ? "Tagging reviews" : "Labelling apps")
      : /^checked/.test(line) ? "Checking apps' reviews" : /^—/.test(line) ? "Filling market" : (j.name || "Running");
    const secs = (Date.now() - t0) / 1000;
    if (j.running && m && +m[2] > 0) {
      const p = Math.min(1, +m[1] / +m[2]), left = p > 0.03 ? secs / p - secs : null;
      st.progress = p;
      // Data jobs fill the lists as they go (the review re-check saves every 10 apps).
      if ((step === "filter" || path === "/api/recent" || (!path && /recent reviews/i.test(j.name || ""))) && m[1] !== lastCount && Date.now() - lastRefresh > 2500) { lastCount = m[1]; lastRefresh = Date.now(); void refreshLive(); }
      st.progressText = `${what} ${m[1]}/${m[2]}` + (left != null ? ` · ~${left >= 60 ? Math.ceil(left / 60) + " min" : Math.max(1, Math.round(left)) + "s"} left` : "");
    } else if (j.running) {
      st.progress = null;
      st.progressText = /Stopping/.test(j.log.at(-1) || "") ? "Stopping…" : `${j.name || "Running"} · ${Math.round(secs)}s`;
    }
    bump();
    if (!j.running) break;
  }
  st.busy = null; st.progressText = ""; st.progress = null;
  if (j.error) st.failedStep = step;
  await load();
  if (j.stopped) flash("Stopped · progress saved");
  else if (j.error) flash("Failed · see log", true);
  else if (typeof then === "function") then();
  else if (then) show(then as Tab);
}
export async function refreshLive() {
  const fresh = await (await fetch("/api/state")).json();
  st.S.apps = fresh.apps; st.S.recent = fresh.recent; st.S.ai = fresh.ai; bump();
}
export function flash(text: string, keep = false) {
  st.flashText = text; bump();
  if (!keep) setTimeout(() => { st.flashText = ""; bump(); }, 3500);
}
export const stopJob = () => { void post("/api/stop"); st.progressText = "Stopping…"; bump(); };
// A page opened (or reloaded) while a job runs shows its progress and waits for it.
async function attachRunning() {
  if (st.attachTried || st.busy) return; st.attachTried = true;
  try { const j = await (await fetch("/api/job")).json(); if (j.running) await run(null, null, { step: st.tab }); } catch { /* offline */ }
}
// Free, quick upkeep runs by itself: the top-grossing check when it's missing or a week old.
async function autoMaintain() {
  if (st.autoTried || st.busy || !st.S.apps.length || st.S.readOnly) return;
  const stale = !st.S.grossing.at || Date.now() - +new Date(st.S.grossing.at) > 7 * 864e5;
  if (!stale) return;
  st.autoTried = true;
  const j = await (await fetch("/api/job")).json();
  if (j.running) return;
  void run("/api/grossing", {}, { step: st.tab });
}
export const labelNiches = () => run("/api/label", {}, { step: "discover", then: "discover" });
const afterAnalyze = (job: string) => () => { st.viewRun = null; openNiche(job, "analysis", (st.S.results || [])[0]?.runId || null); };
export function analyze() {
  void run("/api/analyze", { job: st.chosen, appIds: [...st.picked], stars: st.signal === "recent" ? st.stars : [1, 2], days: st.signal === "recent" && st.win ? st.win : undefined, play: st.withPlay, countries: abroad() }, { step: "niche", then: afterAnalyze(st.chosen!) });
}
export function rerun(r: any, play: boolean) {
  const runMeta = (st.S.runs || []).find((x: any) => x.id === r?.runId);
  const ids = r.appIds?.length ? r.appIds : runMeta?.apps.map((a: any) => a.id);
  void run("/api/analyze", { job: r.job, appIds: ids, stars: r.stars, days: st.signal === "recent" && st.win ? st.win : undefined, play: play || st.withPlay, countries: abroad() }, { step: "niche", then: afterAnalyze(r.job) });
}
export function nextAction(): any {
  const S = st.S, ready = S.llm.ready, m = moodOf(), N = S.niches;
  const needModel = { label: "Set up a model →", cap: "niches and analysis need an LLM", setup: true, run: () => show("settings") };
  if (!N.labelled) {
    if (!ready) return needModel;
    return { label: "Label niches (one time) →", cap: `${fmt(N.missing)} apps · then groups update live`, title: `${S.llm.label} reads each app's name and description once and names its niche`, run: labelNiches };
  }
  if (st.tab !== "niche" || !st.chosen || !st.picked.size) return { label: "Open a niche", cap: "", disabled: true };
  if (!ready) return needModel;
  return { label: `Analyze ${st.picked.size} app${st.picked.size === 1 ? "" : "s"} →`,
    cap: m === "loved" ? "finds what users love" : m === "mixed" ? "finds what users love and hate" : "finds what users complain about",
    title: `Reads recent reviews; ${S.llm.label} labels them; code counts`, run: analyze, analyze: true };
}
export async function toggleWatch(job: string) {
  const w = await (await post("/api/watch/toggle", { job })).json();
  st.S.watch.niches = w.niches;
  if (!st.S.watch.items.some((x: any) => x.job === job)) st.S.watch.items.push({ job, last: null, prev: null, newSpikes: 0 });
  st.S.watch.items = st.S.watch.items.filter((x: any) => w.niches.includes(x.job));
  bump();
}
export async function saveTest(job: string, patch: unknown): Promise<string> {
  const r = await post("/api/test/save", { job, patch });
  const d = await r.json();
  if (!r.ok) return d.error;
  st.S.tests[job] = d; bump();
  return "Saved ✓";
}
export async function openEvidence(kind: string, key: string, title: string) {
  st.ev = { title, sub: "Loading…", reviews: null }; bump();
  const r = curRun();
  try {
    const d = await (await fetch(`/api/evidence?kind=${encodeURIComponent(kind)}&key=${encodeURIComponent(key)}${r?.runId ? "&run=" + encodeURIComponent(r.runId) : ""}`)).json();
    st.ev = { title, sub: `${fmt(d.total)} review${d.total === 1 ? "" : "s"}${d.total > d.reviews.length ? ` · newest ${d.reviews.length} shown` : ""} · newest first`, reviews: d.reviews };
  } catch { st.ev = { title, sub: "Couldn't load the reviews.", reviews: [] }; }
  bump();
}
export const closeEvidence = () => { st.ev = null; bump(); };
export const setDrawer = (open: boolean) => { st.drawer = open; bump(); };
export { post };

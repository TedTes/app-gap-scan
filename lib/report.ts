// Counting happens here, in code. Then everything goes into one HTML page.
import type { App, LabelledGroup, RankedApp, Theme } from "./types.ts";

export interface ThemeCount { id: string; label: string; kind: "problem" | "praise"; action: Theme["action"] | null; move: string | null; effort: Theme["effort"] | null; last90: number; newest: string | null; reviews: number; inStars: number; apps: number; example: string | null }

// A quote that says something: the shortest review with at least 8 words (then 4, then any), up to 140 characters.
export function goodQuote(texts: (string | null | undefined)[]): string | null {
  const t = texts.filter((x): x is string => !!x && !!x.trim()).map((x) => x.trim());
  const words = (x: string) => x.split(/\s+/).length;
  for (const min of [8, 4, 1]) {
    const ok = t.filter((x) => words(x) >= min).sort((a, b) => a.length - b.length);
    if (ok.length) return ok[0].length > 140 ? ok[0].slice(0, 137).replace(/\s+\S*$/, "") + "…" : ok[0];
  }
  return null;
}

export function countThemes(group: LabelledGroup): ThemeCount[] {
  const stars = group.stars?.length ? group.stars : [1, 2];
  type B = { id: string; label: string; kind: "problem" | "praise"; action: Theme["action"] | null; move: string | null; effort: Theme["effort"] | null;
    reviews: number; inStars: number; apps: Set<string>; texts: string[]; last90: number; newest: string | null };
  const byTheme: Record<string, B> = {};
  for (const t of group.themes) byTheme[t.id] = { id: t.id, label: t.label, kind: t.kind ?? "problem", action: t.kind === "praise" ? null : t.action ?? null,
    move: t.kind === "praise" ? null : t.move ?? null, effort: t.kind === "praise" ? null : t.effort ?? null,
    reviews: 0, inStars: 0, apps: new Set(), texts: [], last90: 0, newest: null };
  const cut90 = Date.now() - 90 * 864e5;
  for (const r of group.reviews) {
    for (const t of r.themes) {
      const b = byTheme[t];
      if (!b) continue;
      b.reviews++;
      b.apps.add(r.appId);
      // Recency: how many in the last 90 days, and the newest date.
      if (r.date) { if (Date.parse(r.date) >= cut90) b.last90++; if (!b.newest || r.date > b.newest) b.newest = r.date; }
      if (stars.includes(r.rating)) { b.inStars++; if (r.text) b.texts.push(r.text); }
    }
  }
  return Object.values(byTheme)
    .map(({ texts, ...b }) => ({ ...b, apps: b.apps.size, example: goodQuote(texts) }))
    .filter((b) => b.reviews > 0)
    .sort((a, b) => b.reviews - a.reviews);
}

// Per-app breakdown: reviews and chosen-star reviews per app, and each theme's count per app,
// so the page can show where each competitor falls short.
export function detail(group: LabelledGroup) {
  const stars = group.stars?.length ? group.stars : [1, 2];
  const perApp: Record<string, { id: string; n: number; k: number; play: number }> = {};
  const matrix: Record<string, Record<string, number>> = {};
  // Sources: "play" for Google Play, else the App Store country ("us", "gb"…; "store" in older runs).
  const srcOf = (r: { source?: string; country?: string }) => (r.source === "play" ? "play" : r.country || "store");
  const sourceCounts: Record<string, number> = {}, themeSources: Record<string, Record<string, number>> = {};
  for (const r of group.reviews) {
    const a = (perApp[r.appId] ??= { id: r.appId, n: 0, k: 0, play: 0 });
    a.n++; if (stars.includes(r.rating)) a.k++; if (r.source === "play") a.play++;
    const src = srcOf(r);
    sourceCounts[src] = (sourceCounts[src] || 0) + 1;
    for (const t of r.themes) {
      matrix[t] ??= {}; matrix[t][r.appId] = (matrix[t][r.appId] || 0) + 1;
      themeSources[t] ??= {}; themeSources[t][src] = (themeSources[t][src] || 0) + 1;
    }
  }
  return {
    perApp: Object.values(perApp).sort((a, b) => b.n - a.n),
    matrix, sourceCounts, themeSources,
    inStars: group.reviews.filter((r) => stars.includes(r.rating)).length,
    requestCount: group.reviews.filter((r) => r.request).length,
    whoCount: group.reviews.filter((r) => r.who).length,
  };
}

// Compare with an earlier run of the same niche. Themes are named fresh each run, so they're
// matched by wording (most words in common); the overall numbers always compare.
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["the", "and", "for", "too", "not", "app"].includes(w)));
export function compareRuns(now: LabelledGroup, prev: LabelledGroup, prevAt: string) {
  const sh = (g: LabelledGroup) => { const st = g.stars?.length ? g.stars : [1, 2]; return g.reviews.filter((r) => st.includes(r.rating)).length / Math.max(1, g.reviews.length); };
  const sw = (g: LabelledGroup) => (g.reviews.some((r) => r.switch !== undefined) ? g.reviews.filter((r) => r.switch).length / Math.max(1, g.reviews.length) : null);
  const prevThemes = countThemes(prev).map((t) => ({ ...t, w: words(t.label), share: t.reviews / Math.max(1, prev.reviews.length) }));
  const themes: Record<string, { label: string; share: number }> = {};
  for (const t of countThemes(now)) {
    const w = words(t.label);
    let best: (typeof prevThemes)[number] | null = null, score = 0;
    for (const p of prevThemes) {
      const common = [...w].filter((x) => p.w.has(x)).length, s = common / Math.max(1, Math.min(w.size, p.w.size));
      if (s > score) { score = s; best = p; }
    }
    if (best && score >= 0.5) themes[t.id] = { label: best.label, share: best.share };
  }
  return { at: prevAt, reviews: prev.reviews.length, inStarsShare: sh(prev), switching: sw(prev), themes };
}

// What the analysis says beyond themes: who wants to leave, what they ask for, who they are,
// and how many reviews came in each month. Older runs have no switch/request/who data (null).
export function extras(group: LabelledGroup) {
  const stars = group.stars?.length ? group.stars : [1, 2];
  const byId = new Map(group.reviews.map((r) => [r.id, r]));
  const hasNotes = group.requests !== undefined || group.reviews.some((r) => r.switch !== undefined);
  const sw = group.reviews.filter((r) => r.switch);
  const shortest = (list: { text: string }[]) => goodQuote(list.map((r) => r.text));
  const phrase = (gs?: { label: string; ids: string[] }[]) => gs?.map((g) => ({
    label: g.label, count: g.ids.length,
    apps: new Set(g.ids.map((id) => byId.get(id)?.appId).filter(Boolean)).size,
    example: shortest(g.ids.map((id) => byId.get(id)).filter(Boolean) as { text: string }[]),
  })) ?? null;
  // Month buckets: all reviews, and those with the chosen stars.
  const months: Record<string, { n: number; k: number }> = {};
  for (const r of group.reviews) {
    if (!r.date) continue;
    const m = r.date.slice(0, 7);
    months[m] ??= { n: 0, k: 0 };
    months[m].n++;
    if (stars.includes(r.rating)) months[m].k++;
  }
  return {
    switching: hasNotes ? { count: sw.length, apps: new Set(sw.map((r) => r.appId)).size, example: shortest(sw) } : null,
    requests: hasNotes ? phrase(group.requests) ?? [] : null,
    who: hasNotes ? phrase(group.who) ?? [] : null,
    monthly: Object.entries(months).sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => ({ m, ...v })),
  };
}

// Want to switch / what they ask for / who's asking, for the report page.
function notes(g: LabelledGroup): string {
  const x = extras(g);
  if (!x.switching) return "";
  const list = (title: string, items: { label: string; count: number }[] | null) => items?.length
    ? `<h3>${title}</h3><ul>${items.slice(0, 8).map((i) => `<li>${esc(i.label)} <b>${i.count}</b></li>`).join("")}</ul>` : "";
  return `<h3>Want to switch: ${x.switching.count} reviews (${Math.round((100 * x.switching.count) / Math.max(1, g.reviews.length))}%)</h3>
    <p class="sub">They left, cancelled, or are looking for something else.${x.switching.example ? ` E.g. “${esc(x.switching.example)}”` : ""}</p>
    ${list("What they ask for", x.requests)}${list("Who's asking", x.who)}`;
}

export const starLabel = (stars?: number[]) => {
  const s = [...(stars?.length ? stars : [1, 2])].sort();
  return s.length > 1 && s[s.length - 1] - s[0] === s.length - 1 ? `${s[0]}–${s[s.length - 1]}★` : s.map((x) => x + "★").join(",");
};
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pct = (x?: number) => (x === undefined ? "–" : Math.round(x * 100) + "%");

export function renderHTML({ apps, candidates, labelled, generated }: {
  apps: App[]; candidates: (RankedApp & { job?: string })[]; labelled: LabelledGroup[]; generated: string;
}): string {
  const top = new Set(candidates.map((c) => c.id));
  const useRecent = apps.some((a) => a.recent);
  const points = apps
    .filter((a) => a.ratingCount > 0 && (useRecent ? a.recent : a.rating > 0))
    .map((a) => ({ x: a.ratingCount, y: useRecent ? Math.round(a.recent!.share * 100) : +a.rating.toFixed(2), name: a.name, top: top.has(a.id) }));
  const totalReviews = labelled.reduce((s, c) => s + c.reviews.length, 0);

  const candRows = candidates.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c.name)}</td><td>${esc(c.job || c.category)}</td>
    <td class="n">${c.ratingCount.toLocaleString()}</td><td class="n">${c.rating.toFixed(1)}</td><td class="n">${pct(c.recent?.share)}</td>
    <td class="n">${(c.gapScore ?? 0).toLocaleString()}</td></tr>`).join("");

  const blocks = labelled.map((g) => {
    const n = new Set(g.reviews.map((r) => r.appId)).size;
    const st = starLabel(g.stars), what = g.mood === "loved" ? "what users love" : g.mood === "mixed" ? "what users love and hate" : "what users complain about";
    const rows = countThemes(g).map((t) => `<tr><td>${t.kind === "praise" ? "👍 " : g.mood === "mixed" ? "👎 " : ""}${esc(t.label)}</td><td class="n">${t.reviews}</td>
      <td class="n">${t.inStars}</td><td class="n">${t.apps} / ${n}</td><td class="ex">${esc(t.example || "")}</td></tr>`).join("");
    return `<h2>${esc(g.category)}: ${what}</h2>
      <p class="sub">${g.reviews.length} recent reviews from ${n} apps. "Apps" = how many of them share the theme.</p>
      <table><thead><tr><th>Theme</th><th class="n">Reviews</th><th class="n">${st}</th><th class="n">Apps</th><th>Shortest ${st} example</th></tr></thead>
      <tbody>${rows}</tbody></table>${notes(g)}`;
  }).join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Starwedge report</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<style>
body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:1000px;margin:32px auto;padding:0 20px;color:#1f1f1f}
h1{font-size:24px;font-weight:600;margin:0}h2{font-size:18px;margin:36px 0 4px}.sub{color:#666;margin:0 0 12px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:7px 8px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}
th{font-weight:600;color:#555}.n{text-align:right;white-space:nowrap}.ex{color:#555;font-style:italic}
.box{border:1px solid #eee;border-radius:12px;padding:16px;height:440px}
</style></head><body>
<h1>Where are many users unhappy?</h1>
<p class="sub">${apps.length} App Store apps scanned · ${totalReviews} reviews read · ${esc(generated)}</p>
<div class="box"><canvas id="c"></canvas></div>
<p class="sub">Each dot is an app. Right = more ratings. ${useRecent ? "Up = higher share of 1–2★ in its latest reviews." : "Down = lower average rating."} Orange = the apps whose reviews were read.</p>
<h2>Apps analyzed</h2>
<p class="sub">Gap score = ratings × ${useRecent ? "share of recent reviews that are 1–2★" : "(5 − stars) ÷ 4"}.</p>
<table><thead><tr><th>#</th><th>App</th><th>Job</th><th class="n">Ratings</th><th class="n">Stars</th><th class="n">Recent 1–2★</th><th class="n">Gap score</th></tr></thead><tbody>${candRows}</tbody></table>
${blocks}
<script>
const pts=${JSON.stringify(points)};
new Chart(document.getElementById('c'),{type:'scatter',data:{datasets:[
 {label:'Other apps',data:pts.filter(p=>!p.top),backgroundColor:'rgba(120,120,120,.35)',pointRadius:3},
 {label:'Reviews read',data:pts.filter(p=>p.top),backgroundColor:'#E8743B',pointRadius:6}]},
 options:{maintainAspectRatio:false,plugins:{legend:{position:'bottom'},tooltip:{callbacks:{label:c=>c.raw.name+' · '+c.raw.x.toLocaleString()+' ratings · '+c.raw.y${useRecent ? "+'% 1–2★'" : "+'★'"}}}},
  scales:{x:{type:'logarithmic',grid:{display:false},title:{display:true,text:'Number of ratings (log scale)'},
   ticks:{autoSkip:false,callback:v=>[1e2,1e3,1e4,1e5,1e6,1e7].includes(v)?v.toLocaleString():''}},
   y:${useRecent ? "{min:0,max:100,title:{display:true,text:'Recent reviews that are 1–2★ (%)'}}" : "{max:5,title:{display:true,text:'Average rating'}}"}}}});
</script></body></html>`;
}

// Counting happens here, in code. Then everything goes into one HTML page.
import type { App, LabelledGroup, RankedApp } from "./types.ts";

export interface ThemeCount { id: string; label: string; kind: "problem" | "praise"; reviews: number; inStars: number; apps: number; example: string | null }

export function countThemes(group: LabelledGroup): ThemeCount[] {
  const stars = group.stars?.length ? group.stars : [1, 2];
  const byTheme: Record<string, { id: string; label: string; kind: "problem" | "praise"; reviews: number; inStars: number; apps: Set<string>; example: string | null }> = {};
  for (const t of group.themes) byTheme[t.id] = { id: t.id, label: t.label, kind: t.kind ?? "problem", reviews: 0, inStars: 0, apps: new Set(), example: null };
  for (const r of group.reviews) {
    for (const t of r.themes) {
      const b = byTheme[t];
      if (!b) continue;
      b.reviews++;
      b.apps.add(r.appId);
      if (stars.includes(r.rating)) {
        b.inStars++;
        if (r.text && (!b.example || r.text.length < b.example.length)) b.example = r.text.slice(0, 140);
      }
    }
  }
  return Object.values(byTheme)
    .map((b) => ({ ...b, apps: b.apps.size }))
    .filter((b) => b.reviews > 0)
    .sort((a, b) => b.reviews - a.reviews);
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
      <tbody>${rows}</tbody></table>`;
  }).join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>App gap scan</title>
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

// Niche brief: one clean page per analyzed niche, to share or turn into a post.
// Everything is counted in code from the saved run; no extra model call.
import type { App } from "./types.ts";
import type { RunFile } from "./runs.ts";
import { countThemes, extras, starLabel } from "./report.ts";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (x: number | null | undefined) => (x == null ? "–" : Math.round(x * 100) + "%");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const shortName = (n: string) => n.split(/[:\-–|]/)[0].trim();
const COUNTRY_NAMES: Record<string, string> = { us: "US", ca: "Canada", gb: "UK", au: "Australia", de: "Germany", fr: "France", in: "India", es: "Spain", it: "Italy", br: "Brazil", jp: "Japan", mx: "Mexico", nl: "Netherlands" };

// Reviews per month (bars) and the share with the chosen stars (line), as a small inline SVG.
function monthlySvg(monthly: { m: string; n: number; k: number }[]): string {
  const M = monthly.slice(-12);
  if (M.length < 2) return "";
  const W = 640, H = 170, pad = { l: 34, r: 34, t: 10, b: 26 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const max = Math.max(...M.map((x) => x.n), 1), bw = iw / M.length;
  const x = (i: number) => pad.l + i * bw + bw / 2;
  const bars = M.map((v, i) => { const h = (v.n / max) * ih; return `<rect x="${(x(i) - bw * 0.32).toFixed(1)}" y="${(pad.t + ih - h).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="#e7e5e4"/>`; }).join("");
  const pts = M.map((v, i) => (v.n >= 5 ? [x(i), pad.t + ih - (v.k / v.n) * ih] : null));
  const line = pts.filter(Boolean).map((p) => p!.map((n) => n.toFixed(1)).join(",")).join(" ");
  const dots = pts.map((p, i) => (p ? `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="#e8743b"><title>${M[i].m}: ${M[i].n} reviews, ${pct(M[i].k / M[i].n)}</title></circle>` : "")).join("");
  const label = (m: string) => new Date(m + "-15").toLocaleDateString("en-US", { month: "short" });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Reviews per month">
    <line x1="${pad.l}" y1="${pad.t + ih}" x2="${W - pad.r}" y2="${pad.t + ih}" stroke="#d6d3d1"/>
    ${[0, 50, 100].map((v) => `<text x="${W - pad.r + 6}" y="${(pad.t + ih - (v / 100) * ih + 4).toFixed(1)}" font-size="10" fill="#a8a29e">${v}%</text>`).join("")}
    <text x="${pad.l - 6}" y="${pad.t + 8}" font-size="10" fill="#a8a29e" text-anchor="end">${fmt(max)}</text>
    ${bars}<polyline fill="none" stroke="#e8743b" stroke-width="2.2" stroke-linejoin="round" points="${line}"/>${dots}
    ${M.map((v, i) => `<text x="${x(i).toFixed(1)}" y="${H - 8}" font-size="10" fill="#78716c" text-anchor="middle">${label(v.m)}</text>`).join("")}
  </svg>`;
}

export function renderBrief(run: RunFile, currentApps: App[]): string {
  const g = run.labelled, stars = g.stars?.length ? g.stars : [1, 2], st = starLabel(stars);
  const themes = countThemes(g), x = extras(g);
  const byId = new Map(currentApps.map((a) => [a.id, a]));
  const total = g.reviews.length, inStars = g.reviews.filter((r) => stars.includes(r.rating)).length;
  const play = g.reviews.filter((r) => r.source === "play").length;
  const unhappy = g.mood !== "loved";
  const problems = themes.filter((t) => t.kind !== "praise");
  const date = new Date(run.at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const where = COUNTRY_NAMES[run.country || "us"] || (run.country || "us").toUpperCase();

  // What to build first: the biggest shared problems, then the most asked-for features.
  // Only what a newcomer can win on: features to build better and pricing to do differently.
  // Table stakes (crashes, bugs…) are listed apart: they must work, but don't win users.
  const verb = (t: { action?: string | null }) => (t.action === "pricing" ? "Price it differently" : "Do it better");
  const actionable = problems.filter((t) => t.action !== "table_stakes"), stakes = problems.filter((t) => t.action === "table_stakes");
  const build = [
    ...actionable.slice(0, 3).map((t) => t.move
      ? `<li><b>${esc(t.move)}</b> <span>fixes “${esc(t.label.toLowerCase())}” · ${fmt(t.reviews)} reviews${t.effort ? ` · ${t.effort} effort` : ""}</span></li>`
      : `<li><b>${verb(t)}: ${esc(t.label)}</b> <span>${fmt(t.reviews)} reviews · ${t.apps} of ${run.apps.length} apps</span></li>`),
    ...(x.requests || []).slice(0, 2).map((r) => `<li><b>Add: ${esc(r.label)}</b> <span>asked in ${fmt(r.count)} reviews</span></li>`),
  ].join("") + (stakes.length ? `<li class="stakes"><b>Must also work: ${stakes.slice(0, 3).map((t) => esc(t.label.toLowerCase())).join(", ")}</b> <span>table stakes</span></li>` : "");

  const appsRows = run.apps.map((a) => {
    const now = byId.get(a.id);
    const months = now?.lastUpdate ? Math.floor((Date.now() - Date.parse(now.lastUpdate)) / (30.44 * 864e5)) : null;
    return `<tr><td>${esc(shortName(a.name))}<div class="dev">${esc(a.developer)}</div></td><td class="n">${fmt(now?.ratingCount ?? a.ratingCount)}</td>
      <td class="n">${(now?.rating ?? a.rating).toFixed(1)}★</td><td class="n">${pct(a.low)}</td>
      <td class="n">${now?.grossing ? "#" + now.grossing.rank : "–"}</td><td class="n hide-sm">${months == null ? "–" : months < 1 ? "this month" : months + " mo ago"}</td></tr>`;
  }).join("");

  const list = (items: { label: string; count: number }[] | null) => (items?.length
    ? `<ol>${items.slice(0, 6).map((i) => `<li><span>${esc(i.label)}</span><b>${fmt(i.count)}</b></li>`).join("")}</ol>` : `<p class="muted">Not enough to group.</p>`);

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(cap(g.category))}: niche brief</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f5f4;color:#1c1917;font:15px/1.55 -apple-system,BlinkMacSystemFont,"Inter","Segoe UI",system-ui,sans-serif}
.page{max-width:820px;margin:28px auto;background:#fff;border:1px solid #e7e5e4;border-radius:18px;padding:36px 40px}
.kicker{display:flex;align-items:center;gap:10px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#78716c}
.kicker svg{width:22px;height:22px}
h1{font-size:30px;line-height:1.15;letter-spacing:-.02em;margin:10px 0 6px}h1 em{font-style:normal;color:#e8743b}
.lede{color:#57534e;margin:0 0 22px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:0 0 26px}
.kpi{background:#fafaf9;border:1px solid #f0efed;border-radius:12px;padding:12px 14px}.kpi b{display:block;font-size:24px;letter-spacing:-.02em}.kpi span{font-size:12px;color:#78716c}
h2{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#78716c;margin:28px 0 10px;padding-top:18px;border-top:1px solid #f0efed}
.build{list-style:none;margin:0;padding:0;counter-reset:b}.build li{counter-increment:b;display:flex;gap:12px;align-items:baseline;padding:9px 0;border-bottom:1px dashed #e7e5e4}
.build li:before{content:counter(b);flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#1c1917;color:#fff;font-size:12px;font-weight:700}
.build li span{color:#78716c;font-size:13px;margin-left:auto;white-space:nowrap}
.build li.stakes:before{content:"·";background:#e7e5e4;color:#57534e}.build li.stakes b{font-weight:500;color:#57534e}
table{width:100%;border-collapse:collapse;font-size:14px}th{font-size:12px;color:#78716c;font-weight:500;text-align:left;padding:6px 8px;border-bottom:1px solid #e7e5e4}
td{padding:8px;border-bottom:1px solid #f5f5f4;vertical-align:top}.n{text-align:right;white-space:nowrap}.dev{font-size:12px;color:#a8a29e}
.bar{height:6px;border-radius:3px;background:#e8743b;min-width:2px}.ex{color:#78716c;font-style:italic;font-size:13px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}.cols h3{font-size:14px;margin:0 0 6px}
ol{list-style:none;margin:0;padding:0}ol li{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px dashed #e7e5e4;font-size:14px}
.muted{color:#a8a29e;font-size:13px}svg{width:100%;height:auto}
.foot{margin-top:28px;font-size:12px;color:#a8a29e;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.print{position:fixed;right:16px;bottom:16px;border:0;background:#1c1917;color:#fff;border-radius:999px;padding:10px 16px;font:inherit;font-size:13px;cursor:pointer}
@media (max-width:640px){.page{margin:0;border-radius:0;border:0;padding:24px 18px}.kpis{grid-template-columns:1fr 1fr}.cols{grid-template-columns:1fr}h1{font-size:25px}.hide-sm{display:none}}
@media print{body{background:#fff}.page{border:0;margin:0;padding:0}.print{display:none}}
</style></head><body><div class="page">
<div class="kicker"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#18181b"/><g transform="translate(3.1 4.9)"><polygon fill="#fff" points="12,2.4 14.35,8.76 15.8,13.24 17.64,19.77 12,16 6.36,19.77 8.2,13.24 2.87,9.03 9.65,8.76"/><polygon fill="#e8743b" points="16.16,8.17 22.94,8.44 17.61,12.65"/></g></svg>Niche brief · ${esc(date)}</div>
<h1>${esc(cap(g.category))}: <em>${unhappy ? "where users are unhappy" : "what users love"}</em></h1>
<p class="lede">${fmt(total)} ${run.days ? `reviews from the last ${run.days} days` : "recent reviews"} of ${run.apps.length} app${run.apps.length === 1 ? "" : "s"} (${esc(run.apps.map((a) => shortName(a.name)).join(", "))}), ${play ? `${fmt(total - play)} from the App Store and ${fmt(play)} from Google Play` : "from the App Store"}, ${esc(where)}.</p>
<div class="kpis">
  <div class="kpi"><b>${pct(inStars / Math.max(1, total))}</b><span>of reviews are ${st}</span></div>
  <div class="kpi"><b>${x.switching ? pct(x.switching.count / Math.max(1, total)) : "–"}</b><span>want to switch</span></div>
  <div class="kpi"><b>${problems.length ? fmt(problems[0].reviews) : "–"}</b><span>${problems.length ? "say: " + esc(problems[0].label.toLowerCase()) : "top problem"}</span></div>
  <div class="kpi"><b>${run.apps.filter((a) => byId.get(a.id)?.grossing).length} / ${run.apps.length}</b><span>apps on a top-grossing chart</span></div>
</div>
${build ? `<h2>What to build first</h2><ol class="build">${build}</ol>` : ""}
<h2>${unhappy ? "Problems" : "What users value"}, ranked</h2>
<table><thead><tr><th>Theme</th><th class="hide-sm" style="width:22%"></th><th class="n">Reviews</th><th class="n">${st}</th><th class="n">Apps</th></tr></thead><tbody>
${themes.slice(0, 10).map((t) => `<tr><td>${esc(t.label)}${t.example ? `<div class="ex">“${esc(t.example.slice(0, 110))}”</div>` : ""}</td><td class="hide-sm"><div class="bar" style="width:${Math.round((100 * t.reviews) / Math.max(1, themes[0].reviews))}%"></div></td><td class="n">${fmt(t.reviews)}</td><td class="n">${fmt(t.inStars)}</td><td class="n">${t.apps} / ${run.apps.length}</td></tr>`).join("")}
</tbody></table>
${x.switching ? `<div class="cols" style="margin-top:22px"><div><h3>What they ask for</h3>${list(x.requests)}</div><div><h3>Who's asking</h3>${list(x.who)}</div></div>
${x.switching.example ? `<p class="ex" style="margin-top:14px">Wants to switch: “${esc(x.switching.example)}”</p>` : ""}` : ""}
${x.monthly.length >= 2 ? `<h2>Reviews per month · share that are ${st}</h2>${monthlySvg(x.monthly)}<p class="muted">Bars: reviews analyzed per month. Line: share that are ${st} (months with under 5 reviews left out). Busy apps only reach back a few weeks, so read the line, not the bars.</p>` : ""}
<h2>The apps</h2>
<table><thead><tr><th>App</th><th class="n">Ratings</th><th class="n">Avg</th><th class="n">Recent ${st}</th><th class="n">Grossing</th><th class="n hide-sm">Updated</th></tr></thead><tbody>${appsRows}</tbody></table>
<div class="foot"><span>Made with Starwedge · github.com/TedTes/starwedge</span><span>Reviews tagged by ${esc(run.model)}; counts done in code.</span></div>
</div><button class="print" onclick="print()">Save as PDF</button></body></html>`;
}

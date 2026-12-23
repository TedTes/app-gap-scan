// Counting happens here, in code. Then everything goes into one HTML page.
export function countThemes(cat) {
  const byTheme = {};
  for (const t of cat.themes) byTheme[t.id] = { ...t, reviews: 0, lowStar: 0, apps: new Set(), example: null };
  for (const r of cat.reviews) {
    for (const t of r.themes) {
      const b = byTheme[t];
      if (!b) continue;
      b.reviews++;
      b.apps.add(r.appId);
      if (r.rating <= 2) {
        b.lowStar++;
        if (!b.example || r.text.length < b.example.length) b.example = r.text.slice(0, 140);
      }
    }
  }
  return Object.values(byTheme)
    .map((b) => ({ ...b, apps: b.apps.size }))
    .filter((b) => b.reviews > 0)
    .sort((a, b) => b.reviews - a.reviews);
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function renderHTML({ apps, candidates, labelled, generated }) {
  const top = new Set(candidates.map((c) => c.id));
  const points = apps.filter((a) => a.ratingCount > 0 && a.rating > 0)
    .map((a) => ({ x: a.ratingCount, y: +a.rating.toFixed(2), name: a.name, genre: a.genre, top: top.has(a.id) }));
  const totalReviews = labelled.reduce((s, c) => s + c.reviews.length, 0);

  const candRows = candidates.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c.name)}</td><td>${esc(c.job || c.category)}</td>
    <td class="n">${c.ratingCount.toLocaleString()}</td><td class="n">${c.rating.toFixed(1)}</td>
    <td class="n">${c.price ? "$" + c.price : "free"}</td><td class="n">${(c.gapScore ?? 0).toLocaleString()}</td></tr>`).join("");

  const catBlocks = labelled.map((cat) => {
    const rows = countThemes(cat).map((t) => `<tr><td>${esc(t.label)}</td><td class="n">${t.reviews}</td>
      <td class="n">${t.lowStar}</td><td class="n">${t.apps} / ${new Set(cat.reviews.map((r) => r.appId)).size}</td>
      <td class="ex">${esc(t.example || "")}</td></tr>`).join("");
    return `<h2>${esc(cat.category)}: what users complain about</h2>
      <p class="sub">${cat.reviews.length} recent reviews. "Apps" = how many of these apps share the complaint.</p>
      <table><thead><tr><th>Problem</th><th>Reviews</th><th>1–2★</th><th>Apps</th><th>Shortest 1–2★ example</th></tr></thead>
      <tbody>${rows}</tbody></table>`;
  }).join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>App gap scan</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<style>
body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:1000px;margin:32px auto;padding:0 20px;color:#1f1f1f}
h1{font-size:24px;font-weight:600;margin:0}h2{font-size:18px;margin:36px 0 4px}.sub{color:#666;margin:0 0 12px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:7px 8px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}
th{font-weight:600;color:#555}.n{text-align:right;white-space:nowrap}.ex{color:#555;font-style:italic}
.box{border:1px solid #eee;border-radius:12px;padding:16px}
</style></head><body>
<h1>Where are many users unhappy?</h1>
<p class="sub">${apps.length} App Store apps scanned · ${totalReviews} reviews read · ${esc(generated)}</p>
<div class="box" style="height:460px"><canvas id="c"></canvas></div>
<p class="sub">Each dot is an app. Right = more ratings (demand). Down = lower average rating. Orange = the ${candidates.length} apps whose reviews were read.</p>
<h2>Apps analyzed</h2>
<p class="sub">Gap score = ratings weighted by how far the app sits below 5 stars.</p>
<table><thead><tr><th>#</th><th>App</th><th>Job</th><th class="n">Ratings</th><th class="n">Stars</th><th class="n">Price</th><th class="n">Gap score</th></tr></thead><tbody>${candRows}</tbody></table>
${catBlocks}
<script>
const pts=${JSON.stringify(points)};
new Chart(document.getElementById('c'),{type:'scatter',data:{datasets:[
 {label:'Other apps',data:pts.filter(p=>!p.top),backgroundColor:'rgba(120,120,120,.35)',pointRadius:3},
 {label:'Reviews read',data:pts.filter(p=>p.top),backgroundColor:'#E8743B',pointRadius:6}]},
 options:{maintainAspectRatio:false,plugins:{tooltip:{callbacks:{label:c=>c.raw.name+' ('+c.raw.genre+') · '+c.raw.x.toLocaleString()+' ratings · '+c.raw.y+'★'}},
  legend:{position:'bottom'}},
  scales:{x:{type:'logarithmic',title:{display:true,text:'Number of ratings (log scale)'},grid:{display:false},ticks:{autoSkip:false,callback:v=>[1e2,1e3,1e4,1e5,1e6,1e7].includes(v)?v.toLocaleString():''}},
          y:{min:Math.max(1,Math.floor(Math.min(...pts.map(p=>p.y)))),max:5,title:{display:true,text:'Average rating'}}}}});
</script></body></html>`;
}

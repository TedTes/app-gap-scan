// Starwedge engine: the scoring the page, the server and the MCP tools all share, so they always agree.
// Plain JavaScript with no imports or exports: the page loads it as /engine.js, and Node imports it
// for its side effect. Either way it sets globalThis.StarEngine.
//
// Apps here are the page's app view (server.ts → state().apps): rv = each checked review as
// (age in days × 10 + stars), upd/rel = days since the last update / first release, gross = top-grossing rank.
// ctx = { stars: [1, 2], win: 0 | 30 | 90 | 180 | 365 }  (win 0 = every checked review)
globalThis.StarEngine = (() => {
  const WIN_MIN = 10;   // a time window needs this many reviews before its share counts
  const WEAK_MIN = 3;   // niches with fewer apps are ranked after the rest
  const isLowOnly = (st) => st.length === 2 && st.includes(1) && st.includes(2);

  // Reviews checked between `from` and `d` days ago.
  const within = (a, d, from = 0) => (a.rv || []).filter((v) => { const age = Math.floor(v / 10); return age >= from && age <= d; });
  const spanDays = (a) => Math.max(1, ...(a.rv || []).map((v) => Math.floor(v / 10)));

  // Share of an app's recent reviews with the chosen stars (null when unknown).
  function share(a, ctx) {
    const st = ctx.stars;
    if (a.low == null) return null;
    if (ctx.win) {
      if (!a.rv) return null; // checked before dates were kept
      const r = within(a, ctx.win);
      return r.length < WIN_MIN ? null : r.filter((v) => st.includes(v % 10)).length / r.length;
    }
    if (a.hist && a.n) return st.reduce((s, x) => s + (a.hist[x - 1] || 0), 0) / a.n;
    return isLowOnly(st) ? a.low : null;
  }
  // Share over the last 90 days (5+ reviews): the window the neglected and new lists use.
  function share90(a, ctx) {
    if (!a.rv) return null;
    const r = within(a, 90);
    return r.length < 5 ? null : r.filter((v) => ctx.stars.includes(v % 10)).length / r.length;
  }
  // Reviews with the chosen stars per month, from the window (or everything checked). When the checked
  // reviews don't reach back the whole window (busy apps), it's scaled up from the days they cover.
  function perMonth(a, ctx) {
    if (!a.rv?.length) return null;
    const span = spanDays(a), d = ctx.win ? Math.min(ctx.win, span) : span;
    const k = within(a, d).filter((v) => ctx.stars.includes(v % 10)).length;
    return { v: (k / d) * 30, est: !!ctx.win && span < ctx.win, days: d };
  }
  // Spiking: the chosen stars' share in the last 30 days is 20+ points above the 31–365 days before.
  function spike(a, ctx) {
    if (!a.rv) return null;
    const now = within(a, 30), before = within(a, 365, 31);
    if (now.length < 10 || before.length < 10) return null;
    const sh = (r) => r.filter((v) => ctx.stars.includes(v % 10)).length / r.length, x = sh(now), y = sh(before);
    return x - y >= 0.2 ? { now: x, before: y } : null;
  }
  // Neglected (called abandoned in the code and data): no update for a year, still 5+ reviews in 90 days.
  function abandoned(a) {
    if (a.upd == null || a.upd < 365 || !a.rv) return null;
    const n = within(a, 90).length;
    return n >= 5 ? { months: Math.round(a.upd / 30.4), n } : null;
  }
  // New: first released in the last 12 months. Pace = ratings since launch ÷ months since launch.
  const isNew = (a) => a.kind !== "companion" && a.rel != null && a.rel <= 365;
  const pace = (a) => a.ratingCount / Math.max(1, a.rel / 30.4);
  // One trend for a group: share of the chosen stars per month (last 12, oldest → newest), pooled over its apps.
  function monthlyShare(apps, ctx) {
    const n = Array(12).fill(0), k = Array(12).fill(0);
    for (const a of apps) for (const v of a.rv || []) { const m = Math.floor(Math.floor(v / 10) / 30.44); if (m < 12) { n[m]++; if (ctx.stars.includes(v % 10)) k[m]++; } }
    return n.map((x, i) => (x >= 5 ? k[i] / x : null)).reverse();
  }
  // Rising / falling: the last 3 months against the 9 before (both need data), 10+ points apart.
  function trend(vals) {
    const avg = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const recent = avg(vals.slice(9)), before = avg(vals.slice(0, 9));
    if (recent == null || before == null) return "";
    const d = recent - before;
    return d >= 0.1 ? "rising" : d <= -0.1 ? "falling" : "steady";
  }
  // Gap score for sorting: how many people use it × how unhappy they are.
  const unhappy = (a, ctx, signal) => (signal === "recent" ? share(a, ctx) : (5 - a.rating) / 4);
  const gap = (a, ctx, signal) => Math.round(a.ratingCount * unhappy(a, ctx, signal));

  // The filter: f = { signal, minRatings, maxRatings, minShare, maxStars }; inScope(a) decides categories or search.
  const inRange = (a, f) => a.ratingCount >= f.minRatings && (f.maxRatings == null || a.ratingCount < f.maxRatings) && a.rating > 0;
  const passes = (a, f, ctx, inScope) => inRange(a, f) && inScope(a) &&
    (f.signal === "recent" ? (share(a, ctx) ?? -1) >= f.minShare : a.rating <= f.maxStars);

  // Opening score: 0–100 per niche from what the app measures. Each part is 0–1:
  //   demand 40%  unhappy reviews a month in the niche (log scale: ~1,000/mo = full)
  //   money 20%   any app on a top-grossing chart (unknown until checked = half)
  //   weak best 25%  how unhappy even the best competitor is: the least-hated app in the whole niche
  //                  (every collected app labelled with it, not only those passing the filters; apps with
  //                  1,000+ ratings first, as in a filled market), or the filled market's best
  //   switching 15%  share of analyzed reviews that want to switch (no analysis yet = half)
  // Big players (Google, Microsoft…) in the niche cut the score by 30%.
  // The least-hated credible app in a niche, from all its collected apps (data.apps), not only g.apps.
  function bestApp(g, data, ctx) {
    const seen = new Set(), pool = [];
    for (const a of [...(data.apps || []).filter((x) => x.job === g.job && x.kind !== "companion"), ...g.apps]) {
      if (seen.has(a.id)) continue; seen.add(a.id);
      const s = share(a, ctx);
      if (s != null) pool.push({ a, s });
    }
    const credible = pool.filter((x) => x.a.ratingCount >= 1000), use = credible.length ? credible : pool;
    return use.length ? use.reduce((m, x) => (x.s < m.s ? x : m)) : null;
  }
  // data = { markets, grossingAt, runs, apps }  (apps = every app, for the niche's best competitor)
  function opening(g, data, ctx) {
    const M = data.markets?.[g.job]?.stats;
    const rate = g.apps.reduce((n, a) => n + (perMonth(a, ctx)?.v ?? 0), 0);
    const demand = Math.min(1, Math.log10(rate + 1) / 3);
    const money = g.apps.some((a) => a.gross > 0) ? 1 : data.grossingAt ? 0 : 0.5;
    const b = M?.best ? null : bestApp(g, data, ctx);
    const bestShare = M?.best ? M.best.share : b ? b.s : null;
    const bestName = M?.best ? M.best.name : b ? b.a.name : null;
    const weak = bestShare == null ? 0.5 : Math.min(1, bestShare / 0.6);
    const run = (data.runs || []).find((r) => r.job === g.job && r.switching != null);
    const sw = run ? Math.min(1, run.switching / 0.15) : 0.5;
    const big = (M?.big?.length || g.apps.some((a) => a.big)) ? 0.7 : 1;
    const score = Math.round(100 * (0.4 * demand + 0.2 * money + 0.25 * weak + 0.15 * sw) * big);
    return { score, demand, money, weak, sw, big, rate, bestShare, bestName, fromMarket: !!M?.best, grossN: g.apps.filter((a) => a.gross > 0).length, switching: run ? run.switching : null };
  }
  // Niches from the apps that pass the filter (each app's niche was labelled once by the model).
  // sort: "open" (Opening score) or "unhappy" (the filled market's opportunity). gapOf(a) breaks ties.
  function groups(pass, data, ctx, sort = "open", gapOf = () => 0) {
    const by = new Map(), companions = [];
    let unlabelled = 0;
    for (const a of pass) {
      if (!a.job) { unlabelled++; continue; }
      if (a.kind === "companion") { companions.push(a.name); continue; }
      if (!by.has(a.job)) by.set(a.job, { job: a.job, apps: [], gapScore: 0 });
      const g = by.get(a.job); g.apps.push(a); g.gapScore += gapOf(a);
    }
    for (const g of by.values()) { g.open = opening(g, data, ctx); g.weak = g.apps.length < WEAK_MIN; }
    const opp = (g) => data.markets?.[g.job]?.stats?.opportunity ?? -1;
    const list = [...by.values()].sort((a, b) => (a.weak - b.weak) || (sort === "open" ? b.open.score - a.open.score || b.gapScore - a.gapScore : opp(b) - opp(a) || b.gapScore - a.gapScore));
    return { groups: list, companions, unlabelled };
  }

  return { WIN_MIN, WEAK_MIN, within, spanDays, share, share90, perMonth, spike, abandoned, isNew, pace, monthlyShare, trend, unhappy, gap, inRange, passes, opening, groups };
})();

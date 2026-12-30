"use client";
// Discover, All apps, New, Neglected, Watchlist, Settings.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Chart from "chart.js/auto";
import {
  st, useStore, bump, derive, fmt, pct, fmtK, ago, cap, nicheStyle, whenShort, starLabel, unhappyWord, perMonth, share, share90, spike, abandoned,
  rateText, monthlyShare, reasonLine, FLAGS, E, run, labelNiches, openNiche, show, newApps, winText, spanTip, spanText, setOption,
  COUNTRIES, post, load, nicheApps, inScope, moodOf,
} from "./store.ts";
import { PageHead, FilterBar, SearchBox, ListSearch, listMatch } from "./Shell.tsx";

// ---------- shared bits ----------
export function Sparkline({ vals }: { vals: (number | null)[] }) {
  const W = 96, H = 26, pts = vals.map((v, i) => (v == null ? null : [i * (W / 11), H - v * H]));
  const segs: number[][][] = []; let cur: number[][] = [];
  for (const p of pts) { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } }
  if (cur.length) segs.push(cur);
  const last = pts.filter(Boolean).at(-1);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><line x1="0" y1={H} x2={W} y2={H} stroke="#e4e4e7" />
      {segs.map((s, i) => (s.length > 1 ? <polyline key={i} fill="none" stroke="#e8743b" strokeWidth="1.8" strokeLinejoin="round" points={s.map((p) => p.map((x) => x.toFixed(1)).join(",")).join(" ")} /> : null))}
      {pts.filter(Boolean).map((p, i) => <circle key={i} cx={p![0].toFixed(1)} cy={p![1].toFixed(1)} r="1.6" fill="#e8743b" />)}
      {last ? <circle cx={last[0].toFixed(1)} cy={last[1].toFixed(1)} r="3" fill="#fff" stroke="#e8743b" strokeWidth="1.6" /> : null}</svg>
  );
}
export function TrendWord({ vals }: { vals: (number | null)[] }) {
  const t = E.trend(vals);
  return t === "rising" ? <b className="up">rising</b> : t === "falling" ? <b className="down">falling</b> : <>{t}</>;
}
export function FlagTags({ a }: { a: any }) {
  const sp = spike(a), ab = abandoned(a);
  return (<>
    {sp ? <span className="tag spike" title={`${starLabel()}: ${pct(sp.now)} in the last 30 days vs ${pct(sp.before)} before`}>↑ spiking</span> : null}
    {ab ? <span className="tag aband" title={`No update in ${ab.months} months, still ${ab.n} reviews in the last 90 days`}>neglected</span> : null}
    {a.gross > 0 ? <span className="tag gross" title={`#${a.gross} on the top-grossing chart in its category`}>$ #{a.gross}</span> : null}
  </>);
}
const flagCounts = (apps: any[]) => FLAGS.map((f) => [f, apps.filter(f.test).length] as const).filter(([, n]) => n);
export const CountTags = ({ apps }: { apps: any[] }) => (<>{flagCounts(apps).map(([f, n]) => <span key={f.id} className={`tag ${f.id}`} title={f.tip}>{f.id === "gross" ? "$ " : f.id === "spike" ? "↑ " : ""}{n} {f.label.toLowerCase()}</span>)}</>);
export const Opp = ({ score, tip, id, hidden }: { score: number; tip?: string; id?: string; hidden?: boolean }) => (
  <span id={id} hidden={hidden} className={"opp " + (score >= 60 ? "" : score >= 40 ? "mid" : "low")} title={tip ? `Opening score (0–100)\n${tip}` : undefined}>{id ? `Opening ${score}` : score}</span>
);

// ---------- Discover: niches ranked ----------
export function Discover() {
  const s = useStore(), S = s.S, d = derive(), N = S.niches;
  const gs = d.groups, top = s.showAllGroups ? gs : gs.slice(0, 40);
  const lastRun = (job: string) => (S.runs || []).find((r: any) => r.job === job);
  const unfilled = gs.slice(0, 10).filter((g: any) => !S.markets?.[g.job]).slice(0, 10);
  const recent = s.signal === "recent", m = recent ? moodOf() : "unhappy";
  const countLine = <>{gs.length} niche{gs.length === 1 ? "" : "s"} from the {fmt(d.pass.length)} apps that pass your filters{d.unlabelled ? <> · {d.unlabelled} have no niche yet: <Link href="/settings">label them</Link></> : null}</>;
  return (
    <section className="panel" data-panel="discover">
      <PageHead title={m === "loved" ? "What do users love?" : m === "mixed" ? "What do users say?" : "Where are many users unhappy?"}
        info="Niches ranked by how promising they look, built from the apps that pass your filters. Click one to see everything about it and analyze it.">
        <span className="gsort">Sort <select className="keep" value={s.groupSort} onChange={(e) => setOption("groupSort", e.target.value)}><option value="open">Best openings</option><option value="unhappy">Most unhappy users</option></select></span>
        <SearchBox />
          <button className="ghost small" id="fillAll" hidden={!N.labelled || !unfilled.length || !!s.busy} title={`About ${unfilled.length} min. Searches the App Store for each niche and checks the competitors' reviews.`} onClick={() => run("/api/market/all", { jobs: unfilled.map((g: any) => g.job) }, { step: "discover" })}>{unfilled.length === 1 ? "Find all apps for the top niche" : `Find all apps for the top ${unfilled.length} niches`}</button>
      </PageHead>
      <FilterBar />
      <div id="groups">
        {!N.labelled ? (
          <div className="empty-state"><p>Niches appear once each app's niche is labelled. {S.llm.ready ? "The model does this once (one call per 80 apps); after that the list follows your filters live." : "Set up a model in Settings first."}</p>
            <button className="keep" onClick={() => (S.llm.ready ? labelNiches() : show("settings"))}>{S.llm.ready ? `Label niches (${fmt(N.missing)} apps)` : "Open Settings"}</button></div>
        ) : gs.length ? (<>
          <div className="tablewrap"><table className="nlist"><thead><tr><th className="cnt">{countLine}</th>{recent ? <><th title="How promising the niche looks, 0–100">Opening</th><th className="n">{unhappyWord()}/mo</th><th className="hide-sm">Trend, 12 mo</th></> : <><th /><th /><th className="hide-sm" /></>}<th className="hide-md">Last analysis</th></tr></thead>
            <tbody>{top.map((g: any) => {
              const ns = nicheStyle(g.job), rate = g.apps.reduce((n: number, a: any) => n + (perMonth(a)?.v ?? 0), 0), vals = monthlyShare(g.apps), pts = vals.filter((v: any) => v != null).length;
              const lr = lastRun(g.job), watched = S.watch.niches.includes(g.job);
              return (
                <tr key={g.job} className={`row ${g.weak ? "weakrow" : ""}`} onClick={() => openNiche(g.job)}>
                  <td><div className="nn"><span className="mono" style={ns.style}>{ns.mark}</span><div style={{ minWidth: 0 }}><b>{cap(g.job)}</b>{watched ? <> <span className="st" title="Watching">★</span></> : null}
                    {recent ? <div className="why">{reasonLine(g)}</div> : null}
                    <div className="nsub">{g.apps.length} app{g.apps.length === 1 ? "" : "s"}{g.weak ? <span className="tag weak" title="Fewer than 3 apps: too little evidence to compare with the others, so it's ranked below them">weak evidence</span> : null}<CountTags apps={g.apps} /></div></div></div></td>
                  {recent ? <><td><Opp score={g.open.score} tip={g.open.tip} /></td><td className="n"><b>{rateText({ v: rate })}</b></td>
                    <td className="tr hide-sm">{pts >= 3 ? <><Sparkline vals={vals} /><span><TrendWord vals={vals} /></span></> : <span className="muted">–</span>}</td></> : <><td /><td /><td className="hide-sm" /></>}
                  <td className="an hide-md">{lr ? `analyzed ${whenShort(lr.at)}` : "–"}</td></tr>);
            })}</tbody></table></div>
          {gs.length > 40 ? <button className="ghost small" id="allGroups" style={{ marginTop: 10 }} onClick={() => { s.showAllGroups = !s.showAllGroups; bump(); }}>{s.showAllGroups ? "Show the top 40" : `Show all ${gs.length} niches`}</button> : null}
        </>) : <p className="muted">No app that passes your filters has a niche yet. Loosen the filters{N.missing ? ", or label the new apps" : ""}.</p>}
      </div>
      <p className="note">{d.companions.length ? `Not grouped (companion apps: banks, carriers…): ${d.companions.slice(0, 12).join(", ")}${d.companions.length > 12 ? ` and ${d.companions.length - 12} more` : ""}` : ""}</p>
    </section>
  );
}

// ---------- All apps: chart + ranked list ----------
export function AllApps() {
  const s = useStore(), S = s.S, d = derive(), recent = s.signal === "recent";
  const canvas = useRef<HTMLCanvasElement>(null), chart = useRef<any>(null);
  const [open, setOpen] = useState(false), [hl, setHl] = useState<string | null>(null);
  const yv = (a: any) => (recent ? Math.round(share(a) * 100) : +a.rating.toFixed(2));
  const ws = s.query.trim();
  // Chart: every app in scope; the ones that pass the filter in orange.
  useEffect(() => {
    if (!canvas.current) return;
    const scoped = S.apps.filter((a: any) => a.ratingCount > 0 && a.rating > 0 && inScope(a) && (!recent || share(a) != null));
    const pt = (a: any) => ({ x: a.ratingCount, y: yv(a), name: a.name, id: a.id, span: a.span });
    const data = { datasets: [
      { label: "Highlighted", data: [] as any[], backgroundColor: "#18181b", pointRadius: 8, order: 0 },
      { label: "Pass the filter", data: scoped.filter((a: any) => d.passIds.has(a.id)).map(pt), backgroundColor: "#e8743b", pointRadius: 5, order: 1 },
      { label: "Other apps", data: scoped.filter((a: any) => !d.passIds.has(a.id)).map(pt), backgroundColor: "rgba(113,113,122,.25)", pointRadius: 3, order: 2 }] };
    const yScale: any = recent
      ? { min: 0, max: 100, title: { display: true, text: s.win ? `Reviews in the last ${winText()} that are ${starLabel()}` : `Recent reviews that are ${starLabel()}` }, ticks: { callback: (v: number) => v + "%" } }
      : { min: Math.max(1, Math.floor(Math.min(...scoped.map((a: any) => a.rating), 5))), max: 5, title: { display: true, text: "Average stars" } };
    if (chart.current) { chart.current.data = data; chart.current.options.scales.y = yScale; chart.current.update("none"); return; }
    Chart.defaults.font.size = matchMedia("(max-width:640px)").matches ? 10 : 12;
    chart.current = new Chart(canvas.current, { type: "scatter", data, options: { maintainAspectRatio: false, animation: false,
      plugins: { legend: { position: "bottom", labels: { filter: (l: any) => l.text !== "Highlighted", boxWidth: 10 } },
        tooltip: { callbacks: { label: (c: any) => `${c.raw.name} · ${fmt(c.raw.x)} ratings · ${st.signal === "recent" ? c.raw.y + "% " + starLabel() : c.raw.y + "★"}${c.raw.span ? " · reviews " + spanText(c.raw.span) : ""}` } } },
      scales: { x: { type: "logarithmic", grid: { display: false }, title: { display: true, text: "Number of ratings (log scale)" },
        ticks: { autoSkip: false, callback: (v: any) => ([1e2, 1e3, 1e4, 1e5, 1e6, 1e7].includes(v) ? fmt(v) : "") } }, y: yScale } } as any });
  });
  useEffect(() => () => { chart.current?.destroy(); chart.current = null; }, []);
  useEffect(() => {
    const c = chart.current; if (!c) return;
    const all = [...c.data.datasets[1].data, ...c.data.datasets[2].data];
    c.data.datasets[0].data = hl ? all.filter((p: any) => p.id === hl) : []; c.update("none");
  }, [hl]);
  useEffect(() => { chart.current?.resize(); }, [open]);
  const sortable = (k: string) => ({ className: `n sortable ${(recent ? s.sortBy === k : k === "score") ? "on" : ""}`, onClick: () => { if (!recent) return; s.sortBy = k; bump(); } });
  const words = ws.toLowerCase().split(/\s+/).filter(Boolean);
  return (
    <section className="panel" data-panel="filter">
      <PageHead phoneTitle="All apps" lead={`${d.pass.length} of ${fmt(d.inRange.length)} apps pass your filters`}
        info="Every app that passes your filters: each dot is an app, the list ranks them by unhappy reviews a month. Discover groups the same apps into niches.">
        <SearchBox />
        <button className="small" disabled={!!s.busy} onClick={() => (S.niches.labelled ? show("discover") : S.llm.ready ? labelNiches() : show("settings"))}>{!S.niches.labelled ? "Label niches →" : `See ${d.groups.length} niche${d.groups.length === 1 ? "" : "s"} →`}</button>
      </PageHead>
      <FilterBar />
      <div className="split">
        <div className={"chartcol" + (open ? " open" : "")}><button className="ghost small charttoggle keep" onClick={() => setOpen(!open)}>{open ? "Hide chart" : "Show chart"}</button>
          <div className="chartfold"><div className="chartbox"><canvas ref={canvas} /></div><p className="note">{recent
            ? `Each dot is an app. Right = more ratings. Up = more ${starLabel()} in its ${s.win ? "reviews from the last " + winText() : "recent reviews"}. Top-right is the target.`
            : "Each dot is an app. Right = more ratings. Down = lower average. Star averages are inflated, so 'Recent 1–2★ share' is the sharper signal."}</p></div></div>
        <div className="listcol">
          <div className="flagchips">{recent ? <><span>Only:</span>{FLAGS.map((f) => { const n = d.passAll.filter(f.test).length, dis = f.id === "gross" && !S.grossing.at;
            return <button key={f.id} className={s.onlyFlags.has(f.id) ? "on" : ""} disabled={dis} title={dis ? "Open the data menu (top right) and check top-grossing first" : f.tip} onClick={() => { s.onlyFlags.has(f.id) ? s.onlyFlags.delete(f.id) : s.onlyFlags.add(f.id); bump(); }}>{f.label}<small>{dis ? "" : n}</small></button>; })}</> : null}</div>
          <div className="list"><table><thead><tr><th>#</th><th>App</th><th {...sortable("ratings")}>Ratings</th><th {...sortable("share")}>{recent ? <><span className="rfull">Recent </span>{starLabel()}</> : "Stars"}</th><th {...sortable("rate")} title="Reviews with the chosen stars per month, from each app's recent reviews">{recent ? `${starLabel()} / mo` : ""}</th></tr></thead>
            <tbody id="ranked">{d.pass.length ? d.pass.slice(0, 60).map((a: any, i: number) => { const r = recent ? perMonth(a) : null;
              return (
                <tr key={a.id} className={hl === a.id ? "hl" : ""} onMouseEnter={() => setHl(a.id)} onMouseLeave={() => setHl(null)}><td className="muted">{i + 1}</td>
                  <td className="appc"><div className="nm1" title={a.name + (spanTip(a) ? " · " + spanTip(a) : "")}>{a.name}</div><div className="cat">{a.category}{a.ai ? <span className="tag">AI</span> : null}{a.search ? <span className="tag s">search</span> : null}{recent ? <FlagTags a={a} /> : null}</div></td>
                  <td className="n"><span className="rfull">{fmt(a.ratingCount)}</span><span className="rshort" style={{ display: "none" }}>{fmtK(a.ratingCount)}</span></td>
                  <td className="n"><span className={`pill ${i < S.defaults.limit ? "hot" : ""}`}>{recent ? pct(share(a)) : a.rating.toFixed(2)}</span></td>
                  <td className="n"><span className={`rate ${r?.est ? "est" : ""}`} title={r ? `${r.est ? "Estimated: the checked reviews cover only " + r.days + " days. " : ""}≈ ${rateText(r)} ${starLabel()} reviews a month` : a.low != null ? "Checked before review dates were kept" : ""}>{r ? (r.est ? "~" : "") + rateText(r) : "–"}</span></td></tr>);
            }) : <tr><td colSpan={5} className="muted">{words.length ? "No matching apps pass. Loosen the filter, or search the App Store above." : "No apps pass. Loosen the filter."}</td></tr>}</tbody></table></div>
          <p className="note">“/ mo” = reviews with the chosen stars per month (~ = estimated from a few days of reviews). Click a column to sort. Hover or tap an app for how far back its reviews go.</p>
        </div>
      </div>
    </section>
  );
}

const AppStoreLink = ({ id, title }: { id: string; title?: string }) => <a className="ghost small btnlink" href={`https://apps.apple.com/app/id${id}`} target="_blank" rel="noopener" title={title}>App Store ↗</a>;
const AppCell = ({ a, early }: { a: any; early?: boolean }) => (
  <td><div className="nm1" title={a.name}>{a.name}</div><div className="cat"><span className="dev">{a.dev || ""}</span>{a.job ? <span className="tag">{a.job}</span> : null}{a.gross > 0 ? <span className="tag gross">$ #{a.gross}</span> : null}{early ? <span className="tag weak" title="Under 3 months old: too soon for a steady pace">early</span> : null}</div></td>
);

// ---------- New apps ----------
export function NewApps() {
  const s = useStore();
  const list = newApps().map((a: any) => ({ ...a, pace: E.pace(a), sh: share90(a) }));
  const key = ({ pace: (a: any) => a.pace, newest: (a: any) => -a.rel, unhappy: (a: any) => a.sh ?? -1, ratings: (a: any) => a.ratingCount } as any)[s.newSort];
  list.sort((a: any, b: any) => key(b) - key(a));
  const rel = (d: number) => (d < 61 ? `${d} d ago` : `${Math.round(d / 30.4)} mo ago`);
  return (
    <section className="panel" data-panel="new">
      <PageHead phoneTitle="New apps"
        info="Apps released in the last 12 months, ranked by ratings gained per month since launch. A new app growing fast means someone just proved the demand; if its users are unhappy too, you can come in right behind it.">
        <span className="gsort">Sort <select className="keep" value={s.newSort} onChange={(e) => { s.newSort = e.target.value; bump(); }}><option value="pace">Fastest growing</option><option value="newest">Newest</option><option value="unhappy">Most unhappy</option><option value="ratings">Most ratings</option></select></span>
        <ListSearch value={s.newQ} onChange={(v) => { s.newQ = v; bump(); }} />
      </PageHead>
      <div className="tablewrap"><table className="ovapps abl"><thead><tr><th></th><th className="n">Released</th><th className="n" title="Ratings since launch ÷ months since launch">Ratings / mo</th><th className="n hide-sm">Ratings</th><th className="n hide-sm">{starLabel()}, 90 d</th><th /></tr></thead>
        <tbody>{s.newQ.trim() && !list.some((a: any) => listMatch(a, s.newQ)) ? <tr><td colSpan={6} className="muted">No app here matches “{s.newQ.trim()}”.</td></tr> : null}{list.length ? list.filter((a: any) => !s.newQ.trim() || listMatch(a, s.newQ)).map((a: any) => (
          <tr key={a.id}><AppCell a={a} early={a.rel < 91} /><td className="n" data-l="Released">{rel(a.rel)}</td><td className="n" data-l="Ratings / mo">{fmt(Math.round(a.pace))}</td><td className="n hide-sm" data-l="Ratings">{fmtK(a.ratingCount)}</td><td className="n hide-sm" data-l={`${starLabel()}, 90 d`}>{pct(a.sh)}</td>
            <td className="n acts" style={{ whiteSpace: "nowrap" }}><button className="ghost small" disabled={!a.job} title={a.job ? undefined : "No niche yet: label niches in Settings"} onClick={() => a.job && openNiche(a.job)}>Niche</button> <AppStoreLink id={a.id} /></td></tr>))
          : <tr><td colSpan={6} className="muted">None in your data. Release dates come with each app's details; add categories or refresh the data in Settings.</td></tr>}</tbody></table></div>
      <p className="note">New = first released in the last 12 months. Shows every app in your data, whatever the filters, so only new apps that already reached the charts or search results Starwedge reads. Under 3 months old is marked early: too soon for a steady pace. An old app relaunched under a new App Store listing counts as new.</p>
    </section>
  );
}

// ---------- Neglected apps (internally "abandoned") ----------
export function Neglected() {
  const s = useStore(), S = s.S;
  const list = S.apps.filter((a: any) => a.kind !== "companion" && abandoned(a)).map((a: any) => ({ ...a, ab: abandoned(a), sh: share90(a) }));
  const key = ({ recent: (a: any) => a.ab.n, unhappy: (a: any) => a.sh ?? -1, old: (a: any) => a.upd, ratings: (a: any) => a.ratingCount } as any)[s.abSort];
  list.sort((a: any, b: any) => key(b) - key(a));
  const replace = (a: any) => { if (!a.job) return; openNiche(a.job); setTimeout(() => { st.picked.add(a.id); bump(); }, 0); };
  return (
    <section className="panel" data-panel="abandoned">
      <PageHead phoneTitle="Neglected apps" lead={`${fmt(list.length)} app${list.length === 1 ? "" : "s"} not updated for a year that people still review`}
        info="Apps nobody has updated for a year, that people still review. Their users are still there and the developer isn't: replace the app, or ask to buy it.">
        <span className="gsort">Sort <select className="keep" value={s.abSort} onChange={(e) => { s.abSort = e.target.value; bump(); }}><option value="recent">Most reviews lately</option><option value="unhappy">Most unhappy</option><option value="old">Longest without update</option><option value="ratings">Most ratings</option></select></span>
        <ListSearch value={s.abQ} onChange={(v) => { s.abQ = v; bump(); }} />
      </PageHead>
      <div className="tablewrap"><table className="ovapps abl"><thead><tr><th></th><th className="n">Last update</th><th className="n" title="Reviews in the last 90 days: people still use it">Reviews, 90 d</th><th className="n hide-sm">{starLabel()}, 90 d</th><th className="n hide-sm">Ratings</th><th /></tr></thead>
        <tbody>{s.abQ.trim() && !list.some((a: any) => listMatch(a, s.abQ)) ? <tr><td colSpan={6} className="muted">No app here matches “{s.abQ.trim()}”.</td></tr> : null}{list.length ? list.filter((a: any) => !s.abQ.trim() || listMatch(a, s.abQ)).map((a: any) => (
          <tr key={a.id}><AppCell a={a} /><td className="n" data-l="Last update">{a.ab.months >= 24 ? (a.ab.months / 12).toFixed(1) + " yr" : a.ab.months + " mo"} ago</td><td className="n" data-l="Reviews, 90 d">{fmt(a.ab.n)}</td>
            <td className="n hide-sm" data-l={`${starLabel()}, 90 d`}>{pct(a.sh)}</td><td className="n hide-sm" data-l="Ratings">{fmtK(a.ratingCount)}</td>
            <td className="n acts" style={{ whiteSpace: "nowrap" }}><button className="ghost small" data-replace={a.id} disabled={!a.job} title={a.job ? "Open its niche with this app ticked for Analyze" : "No niche yet: label niches in Settings"} onClick={() => replace(a)}>Replace</button> <AppStoreLink id={a.id} title="App Store page: the developer's contact and website are there" /></td></tr>))
          : <tr><td colSpan={6} className="muted">None right now. {S.apps.some((a: any) => a.low != null && !a.rv) ? "Many apps were checked before review dates were kept: re-check recent reviews in Settings." : "Add categories or re-check later."}</td></tr>}</tbody></table></div>
      <p className="note">Neglected = no update for 12+ months and 5+ reviews in the last 90 days. Shows every app in your data, whatever the filters. Apps checked before review dates were kept need a re-check (Settings → Recent reviews) to show up.</p>
    </section>
  );
}

// ---------- Watchlist ----------
export function Watchlist() {
  const s = useStore(), W = s.S.watch;
  return (
    <section className="panel" data-panel="watch">
      <PageHead phoneTitle="Watchlist" lead={W.niches.length ? `${W.niches.length} niche${W.niches.length === 1 ? "" : "s"} watched${W.lastAt ? ` · last checked ${ago(W.lastAt)}` : " · not checked yet"}` : "Nothing watched yet"}
        info="Watched niches with their unhappy reviews a month, the change since the last re-check, and new spiking apps. A re-check refreshes ratings and recent reviews (free).">
        <button className="ghost small" hidden={!W.niches.length} disabled={!!s.busy} onClick={() => run("/api/watch", {}, { step: "watch" })}>Re-check now</button>
      </PageHead>
      <div>{!W.items.length ? <p className="muted">Nothing watched yet. Open a niche and click ☆ Watch to follow it here: you'll see its unhappy reviews a month, the change since the last check, and new spiking apps.</p>
        : <div className="wlist">{W.items.map((it: any) => { const L = it.last, P = it.prev, ns = nicheStyle(it.job), d = L && P && P.rate ? (L.rate - P.rate) / P.rate : null;
          return (
            <div key={it.job} className="witem" onClick={() => openNiche(it.job)}><span className="mono" style={ns.style}>{ns.mark}</span>
              <div><div className="wn">{cap(it.job)} {it.newSpikes ? <span className="alert">{it.newSpikes} new spike{it.newSpikes === 1 ? "" : "s"}</span> : null}</div>
                <div className="ws">{L ? `${L.apps} apps · ${L.spiking.length} spiking · ${L.abandoned.length} neglected · checked ${ago(L.at)}` : "Not checked yet"}</div></div>
              <div className="wr">{L ? <>≈ <b>{fmt(L.rate)}</b> {unhappyWord()}/mo{d != null && Math.abs(d) >= 0.05 ? <> <b className={d > 0 ? "up" : "down"}>{d > 0 ? "↑" : "↓"}{Math.round(Math.abs(d) * 100)}%</b></> : null}</> : null}</div></div>);
        })}</div>}</div>
    </section>
  );
}

// ---------- Settings ----------
export function Settings() {
  const s = useStore(), S = s.S, L = S.llm;
  const [prov, setProv] = useState(L.provider), [model, setModel] = useState(L.model), [key, setKey] = useState(""), [msg, setMsg] = useState("");
  useEffect(() => { setProv(L.provider); setModel(L.model); }, [L.provider, L.model]);
  const p = L.providers.find((x: any) => x.id === prov) || L.providers[0];
  const N = S.niches, G = S.grossing, r = S.recent;
  const missing = Math.max(0, r.eligible - r.attempted);
  const saveModel = async () => {
    const body: any = { provider: prov, model }; if (key) body.key = key;
    S.llm = await (await post("/api/llm", body)).json(); setKey(""); setMsg(S.llm.ready ? "Saved ✓" : "Saved, but a key or model is still missing"); bump();
  };
  const test = async () => { setMsg("Testing…"); const t = await (await post("/api/llm/test")).json(); setMsg(t.ok ? "Works ✓" : "Failed: " + t.error.slice(0, 120)); };
  const country = async (c: string) => {
    const res = await post("/api/country", { country: c });
    if (!res.ok) return; location.href = "/apps";
  };
  return (
    <section className="panel" data-panel="settings">
      <PageHead phoneTitle="Settings" lead="Your model, store and data. Everything here is free except the model calls." />
      <div className="setgrid">
        <div className="setcard"><h3>Model</h3><p className="muted">Labels each app's niche and reads reviews in Analyze.</p><div>
          <p className="mnow"><b className={L.ready ? "" : "warn"}>{L.ready ? `Using ${L.label} · ${L.model}` : "No model set up yet"}</b></p>
          <label className="field">Provider <select value={prov} onChange={(e) => { const np = L.providers.find((x: any) => x.id === e.target.value); setProv(e.target.value); setModel(np.id === L.provider ? L.model : np.defaultModel || ""); setKey(""); setMsg(""); }}>
            {L.providers.map((x: any) => <option key={x.id} value={x.id}>{x.label}{x.key === "missing" ? "" : " ✓"}</option>)}</select></label>
          <label className="field">Model <input list="llmModels" placeholder={p.defaultModel || "model name from your provider"} value={model} onChange={(e) => setModel(e.target.value)} /><datalist id="llmModels">{p.defaultModel ? <option value={p.defaultModel} /> : null}</datalist></label>
          <label className="field">API key <input type="password" autoComplete="off" placeholder="Optional: paste a key" value={key} disabled={p.id === "ollama"} onChange={(e) => setKey(e.target.value)} /></label>
          <p className="note">{p.key === "env" ? `Using ${p.keyEnv} from the terminal. Paste a key to override it for this session.`
            : p.key === "session" ? "Using the key you pasted (kept in memory, gone when the page server stops)."
            : p.key === "none needed" ? "No key needed. Ollama must be running on this computer."
            : `No key yet. Paste one, or set ${p.keyEnv} in the terminal before npm run ui. Keys are never saved to disk.`}</p>
          <div className="prow"><button className="small" onClick={saveModel}>Save</button><button className="ghost small" onClick={test}>Test</button><span className="muted">{msg}</span></div>
        </div></div>
        <div className="setcard"><h3>Store country</h3><p className="muted">Each country keeps its own apps and runs.</p>
          <span className="country"><select className="keep" value={S.country} disabled={!!s.busy} onChange={(e) => country(e.target.value)}>
            {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}{COUNTRIES.some(([c]) => c === S.country) ? null : <option value={S.country}>{S.country.toUpperCase()}</option>}</select></span>
          <div>{S.apps.length ? null : <p className="note">No data yet for this country. <button className="linkbtn keep" onClick={() => run("/api/collect", { recent: true }, { step: "settings", then: "discover" })}>Collect apps</button> (top charts of your categories, then their recent reviews; free, about 10 min)</p>}</div></div>
        <div className="setcard"><h3>Data</h3><div>
          <div className="mrow"><div><b>Recent reviews</b><div className="muted">{r.attempted ? <>{fmt(S.apps.length)} apps · reviews checked {r.lastChecked ? ago(r.lastChecked) : ""}<br />{fmt(r.checked)} have enough recent reviews{missing ? <><br /><b>{fmt(missing)} smaller apps not checked yet</b></> : null}</> : `${fmt(S.apps.length)} apps · recent reviews not checked yet`}</div></div>
            <button className="ghost small" disabled={!!s.busy} title={`Reads the latest 50 reviews of every app with 20+ ratings, and up to 200 when they cover under 90 days (busy apps). Apps with under 10 recent reviews are skipped. Free, no model. Apple limits the pace: roughly 5 seconds per app, so about ${Math.max(1, Math.round(Math.max(0, r.eligible) * 5 / 60))} min for all ${fmt(r.eligible)}. Progress is saved as it goes.`}
              onClick={() => run("/api/recent", { force: r.attempted >= r.eligible }, { step: s.tab })}>{!r.attempted ? "Check" : missing ? `Check ${fmt(missing)}` : "Re-check"}</button></div>
          <div className="mrow"><div><b>Top-grossing</b><div className="muted">{G.at ? `${fmt(G.on)} of your apps are on a top-grossing chart · checked ${ago(G.at)}` : "Not checked yet. Shows where users already pay."}</div></div>
            <button className="ghost small" disabled={!!s.busy} title={`Reads Apple's top-grossing chart (top 200) for each of your ${S.categories.length} categories. Free, under a minute.`} onClick={() => run("/api/grossing", {}, { step: "filter" })}>{G.at ? "Re-check" : "Check"}</button></div>
          <div className="mrow"><div><b>Niches</b><div className="muted">{N.labelled ? `${fmt(N.labelled)} apps have a niche${N.missing ? ` · ${fmt(N.missing)} new apps don't yet` : ""}` : "Not labelled yet"}</div></div>
            <button className="ghost small" hidden={!N.missing || !!s.busy} onClick={() => (L.ready ? labelNiches() : undefined)}>{N.labelled ? `Label ${fmt(N.missing)}` : "Label niches"}</button></div>
          <div className="mrow last"><div><b>Report</b><div className="muted">Every analyzed group on one page</div></div>
            <button className="ghost small keep" onClick={() => window.open("/report", "_blank")}>Open report</button></div>
        </div></div>
      </div>
    </section>
  );
}
export { nicheApps, load };

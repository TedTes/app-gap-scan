"use client";
// One niche: Overview, Analysis, Test, History.
import { useEffect, useRef, useState } from "react";
import Chart from "chart.js/auto";
import {
  st, useStore, bump, fmt, pct, fmtK, ago, cap, nicheStyle, whenShort, starLabel, unhappyWord, perMonth, share, rateText, monthlyShare,
  nicheApps, nicheGroup, show, run, toggleWatch, saveTest, openEvidence, rerun, ACTIONS, srcName, shortName, curRun, opts, winText, openNiche,
} from "./store.ts";
import { Howto, InfoTip, MenuBtn } from "./Shell.tsx";
import { Sparkline, TrendWord, FlagTags } from "./Pages.tsx";

const SECS = ["overview", "analysis", "test", "history"];

export default function Niche() {
  const s = useStore(), S = s.S, job = s.nicheJob;
  if (!job) return null;
  const g = nicheGroup(job), ns = nicheStyle(job), runs = (S.runs || []).filter((r: any) => r.job === job);
  const watched = S.watch.niches.includes(job), recent = s.signal === "recent";
  const passN = nicheApps(job).filter((a: any) => a.pass).length;
  const kit = S.tests?.[job], v = kit?.verdict;
  const vr = s.viewRun && !s.viewRun.loading ? s.viewRun : null;
  return (
    <section className="panel" data-panel="niche" id="resultsBox">
      <div className="nhead">
        <MenuBtn />
        <div className="ntitle"><span className="mono big" style={ns.style}>{ns.mark}</span><div><h2>{cap(job)}<InfoTip text={({ overview: "Everything about this niche. Tick the apps to read, then Analyze at the bottom. Tap the Opening score for why it's ranked where it is.", analysis: "What users say in this niche, counted from real reviews. Tap any number, theme or app to read the reviews behind it.", test: "Check in a week whether people would switch, before you build: a landing page with a waitlist, Search Ads on the competitors' names, and a verdict against pass marks you set first.", history: "Every analysis of this niche. Click one to open it in Analysis." } as any)[s.nicheSec]} /></h2>
          <p className="sub">{`${passN} app${passN === 1 ? "" : "s"} pass your filters${passN < 3 ? " (weak evidence)" : ""}${S.markets?.[job] ? ` · market scanned ${ago(S.markets[job].at)}` : ""}${runs.length ? ` · ${runs.length} analys${runs.length === 1 ? "is" : "es"}` : ""}`}</p></div></div>
        <div className="hbtns">
          <span className={"opp " + (g.open.score >= 60 ? "" : g.open.score >= 40 ? "mid" : "low")} hidden={!recent} title={`Opening score (0–100)\n${g.open.tip}`}>{recent ? `Opening ${g.open.score}` : ""}</span>
          <button className="ghost small keep" id="resWatch" onClick={() => toggleWatch(job)}>{watched ? "★ Watching" : "☆ Watch"}</button>
          <button className="ghost small" hidden={!vr?.runId} title="One clean page for this niche: findings, chart and what to build. Share it or save as PDF." onClick={() => vr?.runId && window.open("/brief?run=" + encodeURIComponent(vr.runId), "_blank")}>Brief ↗</button></div>
      </div>
      <div className="ntabs" id="nicheTabs" role="tablist">{SECS.map((sec) => (
        <button key={sec} data-sec={sec} role="tab" className={s.nicheSec === sec ? "on" : ""} onClick={() => show("niche", { sec, keepScroll: true })}>
          {cap(sec)}{sec === "test" ? <> <em>{v ? ({ build: "✓", adjust: "~", drop: "✕" } as any)[v.call] : kit ? "•" : ""}</em></> : null}{sec === "history" ? <> <em>{runs.length || ""}</em></> : null}</button>))}</div>
      {s.nicheSec === "overview" ? <Overview job={job} g={g} /> : null}
      {s.nicheSec === "analysis" ? <Analysis /> : null}
      {s.nicheSec === "test" ? <div className="nsec" data-sec="test"><Howto k="test">Check in a week whether people would switch, before you build: a landing page with a waitlist, Search Ads on the competitors' names, and a verdict against pass marks you set first.</Howto><TestTab job={job} runs={runs} /></div> : null}
      {s.nicheSec === "history" ? <div className="nsec" data-sec="history"><History runs={runs} /></div> : null}
    </section>
  );
}

// ---------- Overview ----------
function growthLine(g: any) {
  // A rating count can be reset by Apple (e.g. a new version): big jumps are treated as a reset, not growth.
  const reset = g.apps.filter((a: any) => a.grow != null && a.ratingCount && Math.abs(a.grow) > 0.5 * a.ratingCount);
  const known = g.apps.filter((a: any) => a.grow != null && !reset.includes(a));
  if (!known.length) return reset.length ? `Growth: rating count was reset for ${reset.length} app${reset.length === 1 ? "" : "s"}, so no trend yet.` : "";
  const total = known.reduce((n: number, a: any) => n + a.grow, 0), base = known.reduce((n: number, a: any) => n + a.ratingCount, 0);
  return <>Growth: <b className={total < 0 ? "neg" : ""}>{total >= 0 ? "+" : ""}{fmtK(Math.abs(total)) === "0" ? total : (total < 0 ? "-" : "") + fmtK(Math.abs(total))}</b> ratings/mo{base ? ` (${total >= 0 ? "+" : ""}${(100 * total / base).toFixed(1)}%)` : ""}{reset.length ? ` · ${reset.length} app${reset.length === 1 ? "" : "s"} left out (rating count reset)` : ""}</>;
}
function Overview({ job, g }: { job: string; g: any }) {
  const s = useStore(), S = s.S, recent = s.signal === "recent";
  const apps = nicheApps(job), rate = g.apps.reduce((n: number, a: any) => n + (perMonth(a)?.v ?? 0), 0), vals = monthlyShare(g.apps), pts = vals.filter((x: any) => x != null).length;
  const parts = g.open.tip.split("\n").filter((l: string) => /^(Demand|Money|Weak best competitor|Switching) \d+/.test(l)).map((l: string) => { const m = l.match(/^(.+?) (\d+): (.*)$/); return m ? { k: m[1], v: +m[2], why: m[3] } : null; }).filter(Boolean);
  const grow = growthLine(g), M = S.markets?.[job], m = M?.stats;
  const sentence = typeof document !== "undefined" ? [...document.querySelectorAll("#sentence .tok .lg, #sentence .allcats")].map((e) => (e as HTMLElement).textContent).join(" · ") : "";
  return (
    <div className="nsec" data-sec="overview">
      <Howto k="niche">Everything about this niche. Tick the apps to read, then Analyze at the bottom. Tap the Opening score for why it's ranked where it is.</Howto>
      <div className="ovgrid">{recent ? <>
        <div className="kpi"><b>{g.open.score}</b><span>Opening score</span><div className="parts">{parts.map((p: any) => (
          <div key={p.k} title={p.why}><span>{p.k.replace("Weak best competitor", "Weak leader")}</span><i><b style={{ width: p.v + "%" }}>{p.v}</b></i><span>{p.v}</span></div>))}</div></div>
        <div className="kpi"><b>{rateText({ v: rate })}</b><span>{unhappyWord()} reviews a month (apps in your filters)</span></div>
        <div className="kpi"><b>{pts >= 3 ? <TrendWord vals={vals} /> : "–"}</b><span>{starLabel()} share, last 12 months</span>{pts >= 3 ? <Sparkline vals={vals} /> : null}</div>
        <div className="kpi"><b>{g.apps.filter((a: any) => a.gross > 0).length} / {g.apps.length}</b><span>{S.grossing.at ? "on a top-grossing chart" : "top-grossing not checked"}</span>{grow ? <span>{grow}</span> : null}</div>
      </> : null}</div>
      <div>{m
        ? <div className="mkt"><span><b>{fmt(m.apps)}</b> apps in the whole market</span><span>typical app <b>{m.typical != null ? pct(m.typical) : "–"}</b> 1–2★</span><span>best app <b>{m.best ? pct(m.best.share) : "–"}</b> 1–2★{m.best ? ` (${shortName(m.best.name)})` : ""}</span>{m.big.length ? <span className="warn">⚠ big players: {m.big.slice(0, 3).join(", ")}</span> : null}</div>
        : <div className="mkt"><span className="muted">Only apps already in your data are shown. Find the whole market to see every competitor and the best one.</span><button className="ghost small" disabled={!!s.busy} title={`Searches the App Store for “${job}”, keeps the apps that do this job, checks their reviews. About 1 min.`} onClick={() => run("/api/market", { job }, { step: "niche" })}>Find all apps in this niche</button></div>}</div>
      <h3 className="sec">Apps in this niche <span className="hint">· {s.picked.size} ticked for Analyze</span></h3>
      <div className="tablewrap"><table className="ovapps"><thead><tr><th /><th>App</th><th className="n">Ratings</th><th className="n">{recent ? `Recent ${starLabel()}` : "Stars"}</th><th className="n">{recent ? `${starLabel()} / mo` : ""}</th></tr></thead>
        <tbody>{apps.length ? apps.map((a: any) => { const r = recent ? perMonth(a) : null;
          return (
            <tr key={a.id} className={a.pass ? "" : "out"}><td><label><input type="checkbox" checked={s.picked.has(a.id)} aria-label={`Analyze ${a.name}`} onChange={(e) => { e.target.checked ? s.picked.add(a.id) : s.picked.delete(a.id); bump(); }} /></label></td>
              <td><div className="nm1" title={a.name}>{a.name}{a.big ? <span className="bigtag">BIG</span> : null}</div><div className="cat"><span className="dev">{a.dev || ""}</span>{recent ? <FlagTags a={a} /> : null}{a.pass ? null : <span className="tag" title="Outside your filters (ratings range, stars or time window)">outside filters</span>}</div></td>
              <td className="n">{fmtK(a.ratingCount)}</td><td className="n">{recent ? pct(share(a)) : a.rating.toFixed(1) + "★"}</td><td className="n">{r ? (r.est ? "~" : "") + rateText(r) : "–"}</td></tr>);
        }) : <tr><td colSpan={5} className="muted">No apps.</td></tr>}</tbody></table></div>
      <p className="note">Score and pre-ticked apps use your filters: {sentence}. Change them on Discover.</p>
    </div>
  );
}

// ---------- Analysis ----------
function Analysis() {
  const s = useStore(), S = s.S, r = curRun();
  if (!r || r.loading) return (
    <div className="nsec" data-sec="analysis"><Howto k="results">What users say in this niche, counted from real reviews. Tap any number, theme or app to read the reviews behind it.</Howto>
      <p className="muted">{r?.loading ? "Loading the analysis…" : "Not analyzed yet. Tick apps in Overview, then Analyze."}</p></div>);
  const stl = starLabel(r.stars), runMeta = (S.runs || []).find((x: any) => x.id === r.runId);
  const appName = (id: string) => { const a = S.apps.find((x: any) => x.id === id) || runMeta?.apps.find((x: any) => x.id === id); return a ? shortName(a.name) : id; };
  const unhappy = r.mood !== "loved", C = r.compare, watched = S.watch.niches.includes(r.job);
  const ev = (kind: string, key: string, title: string) => () => openEvidence(kind, key, title);
  const tags = [`${fmt(r.reviews)} reviews`, r.days ? `last ${r.days} days` : "recent reviews",
    ...(r.sourceCounts && Object.keys(r.sourceCounts).length > 1 ? [Object.entries(r.sourceCounts).sort((a: any, b: any) => b[1] - a[1]).map(([k, n]: any) => `${srcName(k)} ${fmt(n)}`).join(" · ")] : [r.play ? `${fmt(r.play)} from Google Play` : "App Store"]),
    `${stl} = ${unhappy ? "unhappy" : "happy"}`, runMeta ? new Date(runMeta.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "",
    runMeta?.model ? runMeta.model.split("·").pop().trim() : ""].filter(Boolean);
  const delta = (now: number | null, before: number | null | undefined) => {
    if (before == null || now == null) return null;
    const d = Math.round(100 * (now - before));
    return <span className={`delta ${d > 0 ? "up" : d < 0 ? "down" : "flat"}`} title={`Previous run: ${pct(before)}`}>{d > 0 ? "↑" : d < 0 ? "↓" : "±"}{Math.abs(d)}</span>;
  };
  const sw = r.switching, problems = r.themes.filter((t: any) => t.kind !== "praise"), top = (unhappy ? problems : r.themes)[0];
  const grossN = (r.appIds || []).map((id: string) => S.apps.find((a: any) => a.id === id)).filter(Boolean).filter((a: any) => a.gross > 0).length;
  const actionable = problems.filter((t: any) => t.action !== "table_stakes"), stakes = problems.filter((t: any) => t.action === "table_stakes");
  const hasActions = r.themes.some((t: any) => t.action);
  const af = hasActions ? s.actFilter : "all";
  const multi = r.sourceCounts && Object.keys(r.sourceCounts).length > 1;
  const max = Math.max(...r.themes.map((t: any) => t.reviews), 1);
  const winNow = s.signal === "recent" && s.win ? s.win : 0, playNow = s.withPlay;
  return (
    <div className="nsec" data-sec="analysis">
      <Howto k="results">What users say in this niche, counted from real reviews. Tap any number, theme or app to read the reviews behind it.</Howto>
      <div className="rtags">{tags.map((t, i) => <span key={i} className={i === 0 ? "acc" : ""}>{t}</span>)}</div><p className="sub">{(r.appIds || []).map(appName).join(" · ")}</p>
      <div id="resBody">
        <div className="kpis">
          <div className="kpi"><b>{pct(r.inStars / Math.max(1, r.reviews))}{delta(r.inStars / Math.max(1, r.reviews), C?.inStarsShare)}</b><span>of reviews are {stl}</span></div>
          <div className={`kpi ${sw ? "click" : ""}`} onClick={sw ? ev("switch", "", "Want to switch") : undefined}><b>{sw ? pct(sw.count / Math.max(1, r.reviews)) : "–"}{sw ? delta(sw.count / Math.max(1, r.reviews), C?.switching) : null}</b><span>{sw ? `want to switch · ${fmt(sw.count)} reviews` : "want to switch (re-run to see)"}</span></div>
          <div className={`kpi ${top ? "click" : ""}`} onClick={top ? ev("theme", top.id, top.label) : undefined}><b>{top ? fmt(top.reviews) : "–"}</b><span>{top ? (unhappy ? "say: " : "love: ") + top.label.toLowerCase() : "top theme"}</span></div>
          <div className="kpi"><b>{S.grossing.at ? `${grossN} / ${r.apps}` : "?"}</b><span>{S.grossing.at ? "apps on a top-grossing chart" : "top-grossing not checked (data menu)"}</span></div>
        </div>
        {C ? <p className="cmpnote">Arrows compare with the previous run of this niche ({new Date(C.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}, {fmt(C.reviews)} reviews). Themes are matched by wording, so a few may not line up.</p> : null}
        {unhappy && (actionable.length || r.requests?.length || stakes.length) ? <div className="buildbox"><h3>What to build first</h3><ol className="build">
          {actionable.slice(0, 3).map((t: any) => (t.move
            ? <li key={t.id} onClick={ev("theme", t.id, t.label)}><b className="mv">{t.move}<small>fixes “{t.label.toLowerCase()}”</small></b><span>{fmt(t.reviews)} reviews{t.last90 ? ` (${fmt(t.last90)} recent)` : ""}{t.effort ? ` · ${t.effort} effort` : ""}</span></li>
            : <li key={t.id} onClick={ev("theme", t.id, t.label)}><b>{t.action === "pricing" ? "Price it differently" : "Do it better"}: {t.label}</b><span>{fmt(t.reviews)} reviews · {t.apps} of {r.apps} apps</span></li>))}
          {(r.requests || []).slice(0, 2).map((q: any) => <li key={"q" + q.label} onClick={ev("request", q.label, `Asks for: ${q.label}`)}><b>Add: {q.label}</b><span>asked in {fmt(q.count)} reviews</span></li>)}
          {stakes.length ? <li className="stakes" title="Basic reliability: any app must get it right, but it won't win users by itself"><b>Must also work: {stakes.slice(0, 3).map((t: any) => t.label.toLowerCase()).join(", ")}</b><span>table stakes</span></li> : null}
        </ol></div> : null}
        <h3 className="sec" id="resultsTitle">{r.mood === "loved" ? "What users love, ranked" : r.mood === "mixed" ? "What users love and hate, ranked" : "Problems, ranked"}</h3>
        {hasActions ? <div className="flagchips">{[["all", "All", r.themes.length], ...Object.entries(ACTIONS).map(([k, v]) => [k, v.label, r.themes.filter((t: any) => t.action === k).length])].map(([k, l, n]: any) => (
          <button key={k} className={af === k ? "on" : ""} disabled={!n} title={k === "all" ? "" : ACTIONS[k].tip} onClick={() => { s.actFilter = k; bump(); }}>{l}<small>{n}</small></button>))}</div> : null}
        <div className="tablewrap"><table><thead><tr><th>Theme <span className="hint">· tap a row for its reviews</span></th><th style={{ width: "18%" }} className="hide-sm" /><th className="n">Reviews</th><th className="n" title="Share of all reviews in this analysis">Share</th><th className="n hide-sm" title="Of this theme's reviews, how many have the chosen stars">{stl} of them</th>{multi ? <th className="hide-sm" title="Where the problem shows up. ✓ = raised in 2+ places (2+ reviews each): confirmed, not one market's quirk.">Seen in</th> : null}{C ? <th className="n" title="Change in share since the previous run of this niche">vs last run</th> : null}</tr></thead>
          <tbody id="results">{r.themes.filter((t: any) => af === "all" || t.action === af).map((t: any) => {
            const shr = t.reviews / Math.max(1, r.reviews), was = C?.themes?.[t.id], d = was ? Math.round(100 * (shr - was.share)) : null;
            const srcs = Object.entries((r.themeSources || {})[t.id] || {}).sort((a: any, b: any) => b[1] - a[1]) as [string, number][], ok = srcs.filter(([, n]) => n >= 2).length >= 2;
            return (
              <tr key={t.id} onClick={ev("theme", t.id, t.label)}><td>{r.mood === "mixed" ? <span className={`kind ${t.kind}`}>{t.kind === "praise" ? "LOVE" : "HATE"}</span> : null}{t.action ? <span className={`atype ${t.action}`} title={ACTIONS[t.action].tip}>{ACTIONS[t.action].label}</span> : null}{t.label}
                {t.newest ? <span className="rec" title="Reviews of this complaint dated in the last 90 days, and the newest one">{fmt(t.last90)} in the last 90 days · newest {new Date(t.newest).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span> : null}{t.example ? <span className="ex2">“{t.example}”</span> : null}</td>
                <td className="hide-sm"><div className="bar" style={{ width: (100 * t.reviews / max).toFixed(0) + "%" }} /></td>
                <td className="n">{fmt(t.reviews)}</td><td className="n">{pct(shr)}</td><td className="n hide-sm">{pct(t.inStars / Math.max(1, t.reviews))}</td>
                {multi ? <td className="hide-sm seen">{ok ? <b className="conf" title="Raised in 2+ places">✓</b> : null}{srcs.map(([k, n]) => <span key={k} title={`${n} review${n === 1 ? "" : "s"}`}>{srcName(k)}</span>)}</td> : null}
                {C ? <td className="n">{d == null ? <span className="dl flat" title="No matching theme in the previous run">new</span> : <span className={`dl ${d > 0 ? "up" : d < 0 ? "down" : "flat"}`} title={`Previous run: ${was.label}, ${pct(was.share)}`}>{d > 0 ? "↑" : d < 0 ? "↓" : "±"}{Math.abs(d)} pts</span>}</td> : null}</tr>);
          })}</tbody></table></div>
        <Insights r={r} />
        <Matrix r={r} appName={appName} />
        <Monthly r={r} />
        <div className="nextbar"><span className="lbl">Next:</span>
          <button className="ghost small keep" data-next="watch" onClick={() => toggleWatch(r.job)}>{watched ? "★ Watching this niche" : "☆ Watch this niche"}</button>
          <button className="ghost small" disabled={!!s.busy} title={`Analyze the same apps again with your current filter's time window${playNow ? " and Google Play" : ""}`} onClick={() => rerun(r, false)}>Re-run · {winNow ? `last ${winText()}` : "latest reviews"}{playNow ? " + Google Play" : ""}</button>
          {!r.play && !playNow ? <button className="ghost small" disabled={!!s.busy} title="Same apps, adds Google Play reviews" onClick={() => rerun(r, true)}>Re-run with Google Play</button> : null}
          <button className="ghost small" onClick={() => r.runId && window.open("/brief?run=" + encodeURIComponent(r.runId), "_blank")}>Niche brief ↗</button></div>
      </div>
    </div>
  );
}
// Who wants to leave, what they ask for, who they are. (Older runs don't have these.)
function Insights({ r }: { r: any }) {
  if (!r.switching) return null;
  const list = (items: any[], kind: string, empty: string) => items?.length
    ? <ol>{items.slice(0, 6).map((x) => <li key={x.label} onClick={() => openEvidence(kind, x.label, kind === "request" ? `Asks for: ${x.label}` : `Says they're: ${x.label}`)}><span>{x.label}</span><b>{fmt(x.count)}</b></li>)}</ol>
    : <p className="sm">{empty}</p>;
  const sw = r.switching;
  return (
    <div className="insights">
      <div className="card click"><h3>Want to switch</h3><div className="big" onClick={() => openEvidence("switch", "", "Want to switch")}>{fmt(sw.count)}</div>
        <div className="sm">{pct(sw.count / Math.max(1, r.reviews))} of reviews · in {sw.apps} of {r.apps} apps. They left, cancelled, or are looking for something else.</div>{sw.example ? <div className="ex">“{sw.example}”</div> : null}</div>
      <div className="card click"><h3>What they ask for</h3><div className="big">{fmt(r.requestCount ?? 0)}</div><div className="sm">reviews ask for something ({pct((r.requestCount ?? 0) / Math.max(1, r.reviews))})</div>{list(r.requests, "request", "No clear feature requests.")}</div>
      <div className="card click"><h3>Who's asking</h3><div className="big">{pct((r.whoCount ?? 0) / Math.max(1, r.reviews))}</div><div className="sm">say who they are ({fmt(r.whoCount ?? 0)} reviews)</div>{list(r.who, "who", "Reviewers rarely said who they are.")}</div>
    </div>
  );
}
// Where each app falls short: theme × app, as the share of that app's reviews.
function Matrix({ r, appName }: { r: any; appName: (id: string) => string }) {
  const apps = r.perApp || [], themes = r.themes.filter((t: any) => t.kind !== "praise" || r.mood === "loved").slice(0, 8);
  if (apps.length < 2 || !themes.length || !r.matrix) return null;
  const sh = (t: any, a: any) => ((r.matrix[t.id] || {})[a.id] || 0) / Math.max(1, a.n);
  const worst = Object.fromEntries(apps.map((a: any) => [a.id, themes.reduce((b: any, t: any) => (sh(t, a) > sh(b, a) ? t : b), themes[0]).id]));
  const maxS = Math.max(0.01, ...themes.flatMap((t: any) => apps.map((a: any) => sh(t, a))));
  return (
    <div><h3 className="sec">Where each app falls short</h3><p className="note">Share of each app's reviews that mention the theme. The darkest cell in a column is that app's weakest spot. Tap an app for its reviews.</p>
      <div className="tablewrap"><table className="matrix"><tbody>
        <tr><td className="t" />{apps.map((a: any) => <th key={a.id} title={`${appName(a.id)}: ${fmt(a.n)} reviews${a.play ? ` (${fmt(a.play)} Google Play)` : ""}`} onClick={() => openEvidence("app", a.id, appName(a.id))}>{appName(a.id).slice(0, 18)}<small>{fmt(a.n)} reviews</small></th>)}</tr>
        {themes.map((t: any) => <tr key={t.id}><td className="t">{t.label}</td>{apps.map((a: any) => { const v = sh(t, a), k = v / maxS;
          return <td key={a.id} className={worst[a.id] === t.id && v > 0 ? "worst" : ""} style={{ background: `rgba(232,116,59,${(0.06 + 0.6 * k).toFixed(2)})`, color: k > 0.82 ? "#fff" : "var(--ink)" }} title={`${appName(a.id)}: ${fmt((r.matrix[t.id] || {})[a.id] || 0)} of ${fmt(a.n)} reviews`}>{pct(v)}</td>; })}</tr>)}
      </tbody></table></div></div>
  );
}
// Reviews per month in this analysis: all of them (bars) and the share with the chosen stars (line).
function Monthly({ r }: { r: any }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const M = (r.monthly || []).slice(-18);
  useEffect(() => {
    if (!ref.current || M.length < 2) return;
    const label = (m: string) => { const d = new Date(m + "-15"); return d.toLocaleDateString(undefined, { month: "short" }) + " '" + String(d.getFullYear()).slice(2); };
    const c = new Chart(ref.current, { data: { labels: M.map((x: any) => label(x.m)), datasets: [
      { type: "bar", label: "Reviews", data: M.map((x: any) => x.n), backgroundColor: "#e4e4e7", yAxisID: "y", order: 2 },
      { type: "line", label: `${starLabel(r.stars)} share`, data: M.map((x: any) => (x.n >= 5 ? Math.round((100 * x.k) / x.n) : null)), borderColor: "#e8743b", backgroundColor: "#e8743b", pointRadius: 3, spanGaps: true, tension: 0.25, yAxisID: "y1", order: 1 }] } as any,
      options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
        plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, title: { display: true, text: "reviews" }, grid: { color: "#f1f1f3" } },
          y1: { position: "right", min: 0, max: 100, ticks: { callback: (v: any) => v + "%" }, grid: { display: false } }, x: { grid: { display: false } } } } as any });
    return () => c.destroy();
  }, [r]);
  if (M.length < 2) return null;
  const busy = M.at(-1).n > 3 * (M.slice(0, -1).reduce((s: number, x: any) => s + x.n, 0) / Math.max(1, M.length - 1));
  return (
    <div className="monthly"><h3 className="sec">Reviews per month · share that are {starLabel(r.stars)}</h3><div className="chartbox"><canvas ref={ref} /></div>
      <p className="note">From the {fmt(r.reviews)} reviews analyzed. {M.length < 4 ? `Only ${M.length} months of reviews: too short to call a trend. ` : ""}{busy ? "Busy apps only reach back a few weeks, so recent months look bigger; read the line, not the bars. " : ""}Months with under 5 reviews have no share.</p></div>
  );
}

// ---------- History ----------
function History({ runs }: { runs: any[] }) {
  const s = useStore();
  if (!runs.length) return <p className="muted">No analyses yet. Tick apps in Overview, then Analyze.</p>;
  return (<>
    <div className="tablewrap"><table className="hist"><thead><tr><th>When</th><th>Apps</th><th className="n">Reviews</th><th className="hide-sm">Reviews from</th><th className="n hide-sm">Want to switch</th><th className="hide-sm">Top problem</th><th /></tr></thead>
      <tbody>{runs.map((r) => { const on = s.viewRun?.runId === r.id;
        return (
          <tr key={r.id} className={`row ${on ? "on" : ""}`} onClick={() => show("niche", { sec: "analysis", runId: r.id })}><td>{whenShort(r.at)}</td><td>{r.apps.length}</td><td className="n">{fmt(r.reviews)}{r.play ? <> <span className="muted">({fmt(r.play)} Play)</span></> : null}</td>
            <td className="hide-sm">{r.days ? `last ${r.days} days` : "recent"}</td><td className="n hide-sm">{r.switching != null ? pct(r.switching) : "–"}</td><td className="hide-sm">{r.topTheme || "–"}</td><td>{on ? <span className="vw">viewing</span> : null}</td></tr>);
      })}</tbody></table></div>
    <p className="note">Click a run to open it in Analysis. Arrows in Analysis compare each run with the one before it.</p></>);
}

// ---------- Test ----------
function TestTab({ job, runs }: { job: string; runs: any[] }) {
  const s = useStore(), S = s.S, kit = S.tests?.[job], latest = runs[0], v = kit?.verdict;
  const [f, setF] = useState<any>(null), [msg, setMsg] = useState<Record<string, string>>({}), [copied, setCopied] = useState("");
  useEffect(() => { if (kit) setF({ name: kit.name, pitch: kit.pitch, headline: kit.headline, subhead: kit.subhead, bullets: [0, 1, 2].map((i) => kit.bullets[i] || ""), formUrl: kit.formUrl,
    pass: { ...kit.pass }, results: { spend: kit.results?.spend ?? "", taps: kit.results?.taps ?? "", signups: kit.results?.signups ?? "" } }); }, [kit]);
  if (!latest) return <p className="muted">Analyze this niche first: the test is written from what its reviewers complain about.</p>;
  const gen = (runId: string) => run("/api/test/generate", { job, runId }, { step: "niche", then: () => openNiche(job, "test") });
  if (!kit) return (
    <div className="tcard"><h3>Turn this analysis into a one-week test</h3>
      <p>Writes a pitch and a landing page from the problems you can win on, lists the Search Ads targets, and sets up the plan. One small model call (about a cent).</p>
      <button className="keep" disabled={!S.llm.ready || !!s.busy} title={S.llm.ready ? undefined : "Set up a model in Settings"} onClick={() => gen(s.viewRun?.runId || latest.id)}>Write the test kit</button></div>);
  if (!f) return null;
  const save = async (k: string, patch: unknown) => { const m = await saveTest(job, patch); setMsg({ ...msg, [k]: m }); setTimeout(() => setMsg((x) => ({ ...x, [k]: "" })), 2000); };
  const copy = (k: string, text: string) => navigator.clipboard?.writeText(text).then(() => { setCopied(k); setTimeout(() => setCopied(""), 1500); }).catch(() => {});
  const old = kit.runId && kit.runId !== latest.id;
  const inp = (k: string, maxLength: number, label: string) => <label className="field">{label} <input value={f[k]} maxLength={maxLength} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  const num = (grp: string, k: string, label: string) => <label className="field">{label} <input type="number" min="0" value={f[grp][k]} onChange={(e) => setF({ ...f, [grp]: { ...f[grp], [k]: e.target.value } })} /></label>;
  const chips = (xs: string[]) => (xs.length ? xs.map((t) => <span key={t} className="kw">{t}</span>) : <span className="muted">–</span>);
  return (<>
    {old ? <p className="cmpnote">Written from an earlier analysis ({whenShort((runs.find((r) => r.id === kit.runId) || {}).at || kit.createdAt)}). <button className="linkbtn keep" onClick={() => gen(latest.id)}>Rewrite from the latest</button></p> : null}
    <div className="tcard"><div className="tn">1</div><div className="tb"><h3>Pitch</h3>
      <p className="tdesc">Built from the problems you can win on. Edit anything; it's what the page and ads say.</p>
      {inp("name", 40, "Product name")}{inp("pitch", 140, "One-line pitch")}{inp("headline", 80, "Page headline")}
      <label className="field">Under the headline <textarea rows={2} maxLength={200} value={f.subhead} onChange={(e) => setF({ ...f, subhead: e.target.value })} /></label>
      {[0, 1, 2].map((i) => <label key={i} className="field">Benefit {i + 1} <input maxLength={90} value={f.bullets[i]} onChange={(e) => { const b = [...f.bullets]; b[i] = e.target.value; setF({ ...f, bullets: b }); }} /></label>)}
      <div className="prow"><button className="small keep" onClick={() => save("pitch", { name: f.name, pitch: f.pitch, headline: f.headline, subhead: f.subhead, bullets: f.bullets })}>Save</button><span className="muted">{msg.pitch}</span></div></div></div>
    <div className="tcard"><div className="tn">2</div><div className="tb"><h3>Landing page + waitlist</h3>
      <p className="tdesc">One page with an email form. The app runs on your computer, so the form posts to a form service you choose: make a free form with one <b>email</b> field (Tally, Formspree…) and paste its address. Then put the downloaded page online (Netlify Drop or GitHub Pages take a minute).</p>
      <label className="field">Form address <input value={f.formUrl} placeholder="https://formspree.io/f/…" inputMode="url" onChange={(e) => setF({ ...f, formUrl: e.target.value })} /></label>
      <div className="prow"><button className="small keep" onClick={() => save("form", { formUrl: f.formUrl })}>Save</button><a className="btnlink" href={`/test-page?job=${encodeURIComponent(job)}`} target="_blank" rel="noopener">Preview ↗</a><a className="btnlink" href={`/test-page?job=${encodeURIComponent(job)}&download=1`}>Download page</a><span className="muted">{msg.form}</span></div>
      {kit.formUrl ? null : <p className="note warn-note">No form address yet: the page works as a preview but won't collect emails.</p>}</div></div>
    <div className="tcard"><div className="tn">3</div><div className="tb"><h3>Apple Search Ads targets</h3>
      <p className="tdesc">People searching for these are already looking for this kind of app. Bidding on competitors' names is allowed; using their names in your own ad text isn't. Create the campaign at ads.apple.com; you run it, the tool only prepares it.</p>
      <div className="kwrow"><b>Competitors</b><div>{chips(kit.keywords.competitors)}</div><button className="ghost small keep" onClick={() => copy("comp", kit.keywords.competitors.join("\n"))}>{copied === "comp" ? "Copied ✓" : "Copy"}</button></div>
      <div className="kwrow"><b>Problem searches</b><div>{chips(kit.keywords.problems)}</div><button className="ghost small keep" onClick={() => copy("prob", kit.keywords.problems.join("\n"))}>{copied === "prob" ? "Copied ✓" : "Copy"}</button></div>
      <div className="kwrow"><b>Ad angles</b><div>{kit.adAngles.map((a: string) => <div key={a} className="angle">“{a}”</div>)}</div><button className="ghost small keep" onClick={() => copy("angles", kit.adAngles.join("\n"))}>{copied === "angles" ? "Copied ✓" : "Copy"}</button></div></div></div>
    <div className="tcard"><div className="tn">4</div><div className="tb"><h3>Plan and pass marks</h3>
      <p className="tdesc">Set what counts as a pass <b>before</b> you start, so the result decides, not your hopes.</p>
      <ol className="plan"><li><b>Day 1:</b> page online with the form; Search Ads campaign on the targets above, budget spread over 7 days.</li><li><b>Days 2–6:</b> leave it running. Don't change the page mid-test.</li><li><b>Day 7:</b> enter spend, taps and sign-ups below.</li></ol>
      <div className="passrow">{num("pass", "budget", "Budget ($)")}{num("pass", "taps", "Taps to pass")}{num("pass", "signups", "Sign-ups to pass")}</div>
      <div className="prow"><button className="small keep" onClick={() => save("pass", { pass: f.pass })}>Save</button><span className="muted">{msg.pass}</span></div></div></div>
    <div className="tcard"><div className="tn">5</div><div className="tb"><h3>Results</h3>
      <div className="passrow">{num("results", "spend", "Spent ($)")}{num("results", "taps", "Taps")}{num("results", "signups", "Sign-ups")}</div>
      <div className="prow"><button className="small keep" onClick={() => save("results", { results: f.results })}>Get the verdict</button>{kit.results ? <button className="ghost small keep" onClick={() => save("results", { results: null })}>Clear</button> : null}<span className="muted">{msg.results}</span></div>
      {v ? <div className={`verdict ${v.call}`}><b>{({ build: "Build it", adjust: "Adjust the pitch", drop: "Drop it" } as any)[v.call]}</b><span>{v.why}</span></div> : null}</div></div>
  </>);
}
export { opts };

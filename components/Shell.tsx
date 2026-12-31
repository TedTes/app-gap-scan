"use client";
// Everything around the pages: sidebar, header, filters, the job bar, the review drawer.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  st, useStore, bump, load, setNavigate, show, openNiche, derive, fmt, pct, ago, cap, nicheStyle, whenShort, BANDS, WINDOWS, starLabel,
  isLowOnly, moodOf, winText, winShort, opts, changed, run, stopJob, nextAction, nicheApps, shortName, abroad, ABROAD, srcName, setOption,
  undated, newApps, abandoned, closeEvidence, matchesQ, hideTip, COUNTRIES, setDrawer,
} from "./store.ts";

const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#18181b" /><g transform="translate(3.1 4.9)"><polygon fill="#fff" points="12,2.4 14.35,8.76 15.8,13.24 17.64,19.77 12,16 6.36,19.77 8.2,13.24 2.87,9.03 9.65,8.76" /><polygon fill="#e8743b" points="16.16,8.17 22.94,8.44 17.61,12.65" /></g></svg>
);
const ICONS: Record<string, React.ReactNode> = {
  discover: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /><path d="M8 11h6M11 8v6" /></>,
  new: <><path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z" /><path d="M18.5 15.5v4M16.5 17.5h4" /></>,
  abandoned: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  filter: <><rect x="4" y="4" width="6" height="6" rx="1.5" /><rect x="14" y="4" width="6" height="6" rx="1.5" /><rect x="4" y="14" width="6" height="6" rx="1.5" /><rect x="14" y="14" width="6" height="6" rx="1.5" /></>,
  watch: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
};
const NavIcon = ({ k }: { k: string }) => <svg viewBox="0 0 24 24">{ICONS[k]}</svg>;

// ---------- Sidebar ----------
const SBW = { min: 232, max: 440, def: 264 };
function Sidebar() {
  const s = useStore(), S = s.S, drawer = s.drawer;
  const [prefs, setPrefs] = useState({ w: SBW.def, mini: false });
  const [mid, setMid] = useState(false), [midOpen, setMidOpen] = useState(false);
  useEffect(() => {
    try { const p = JSON.parse(localStorage.getItem("gapscan.sidebar") || "{}"); setPrefs((x) => ({ ...x, ...p, w: Math.max(SBW.min, Math.min(SBW.max, +p.w || SBW.def)) })); } catch { /* ignore */ }
    const mq = matchMedia("(min-width:641px) and (max-width:1100px)"); setMid(mq.matches);
    const on = () => { setMid(mq.matches); setMidOpen(false); }; mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const save = (p: typeof prefs) => { setPrefs(p); try { localStorage.setItem("gapscan.sidebar", JSON.stringify(p)); } catch { /* ignore */ } };
  const mini = mid ? !midOpen : prefs.mini;
  useEffect(() => {
    document.documentElement.style.setProperty("--sbw", (mid ? SBW.def : prefs.w) + "px");
    document.body.classList.toggle("sbmini", mini);
    document.body.classList.toggle("sbfloat", mid && midOpen);
  }, [mid, midOpen, mini, prefs.w]);
  const close = () => { setDrawer(false); setMidOpen(false); };
  const drag = (e: React.PointerEvent) => {
    e.preventDefault(); document.body.classList.add("sbdrag");
    let w = prefs.w;
    const move = (ev: PointerEvent) => { w = Math.max(SBW.min, Math.min(SBW.max, Math.round(ev.clientX))); document.documentElement.style.setProperty("--sbw", w + "px"); };
    const up = () => { document.body.classList.remove("sbdrag"); removeEventListener("pointermove", move); removeEventListener("pointerup", up); save({ ...prefs, w }); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const tabNav = (k: string) => (s.tab === k ? "on" : "");
  const nAb = S ? S.apps.filter((a: any) => a.kind !== "companion" && abandoned(a)).length : 0, nNew = S ? newApps().length : 0;
  // My niches: every niche analyzed or watched, once each (most recent analysis first, then watched-only).
  const byNiche = new Map<string, any[]>();
  if (S) { for (const x of S.runs || []) { if (!byNiche.has(x.job)) byNiche.set(x.job, []); byNiche.get(x.job)!.push(x); } for (const j of S.watch.niches) if (!byNiche.has(j)) byNiche.set(j, []); }
  const link = (k: string, href: string, label: string, extra: React.ReactNode = null) => (
    <Link href={href} className={tabNav(k)} data-nav={k} onClick={close}><NavIcon k={k} /><span>{label}</span>{extra}</Link>
  );
  return (
    <>
      <aside id="sidebar" aria-label="Navigation">
        <div className="sbhead"><span className="sblogo" title="Starwedge: finds the missing piece in an app's stars"><Logo /></span><span className="sbtitle"><b>Star<em>wedge</em></b></span>
          <button className="sbbtn keep" id="sbMini" title={mini ? "Expand" : "Collapse"} onClick={() => (mid ? setMidOpen(!midOpen) : save({ ...prefs, mini: !prefs.mini }))}>{mini ? "»" : "«"}</button>
          <button className="sbbtn sbclose keep" aria-label="Close" onClick={close}>×</button></div>
        <nav className="sbnav" id="sbNav" aria-label="Main">
          {link("discover", "/discover", "Discover")}
          {link("new", "/new", "New", nNew ? <em className="navcnt">{nNew}</em> : null)}
          {link("abandoned", "/neglected", "Neglected", nAb ? <em className="navcnt">{nAb}</em> : null)}
          {link("filter", "/apps", "All apps")}
          {link("watch", "/watch", "Watchlist", S?.watch.niches.length ? <em className="navcnt">{S.watch.niches.length}</em> : null)}
        </nav>
        <div className="sblabel">My niches<small>{byNiche.size || ""}</small></div>
        <div id="histList">
          {!S ? null : !byNiche.size ? <p className="empty">Niches you analyze or watch show up here.</p> : [...byNiche].map(([job, list]) => {
            const ns = nicheStyle(job), on = s.tab === "niche" && s.nicheJob === job, w = S.watch.niches.includes(job), it = S.watch.items.find((x: any) => x.job === job);
            const tip = [cap(job), list.length ? `${list.length} analys${list.length === 1 ? "is" : "es"}, last ${whenShort(list[0].at)}` : "not analyzed yet", w ? (it?.last ? `watched · checked ${ago(it.last.at)}` : "watched · not checked yet") : ""].filter(Boolean).join(" · ");
            return (
              <button key={job} className={`hnrow ${on ? "on" : ""}`} title={tip} onClick={() => { close(); openNiche(job, list.length ? "analysis" : "overview", null); }}>
                <span className="mono" style={ns.style}>{ns.mark}</span><span className="hnname">{cap(job)}</span>
                {it?.newSpikes ? <span className="halert" title="New spiking apps since the last check">{it.newSpikes} new</span> : null}
                {w ? <svg className="heye" viewBox="0 0 24 24" aria-label="Watched"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></svg> : null}
              </button>);
          })}
        </div>
        <DataStatus />
        <nav className="sbnav sbfoot" aria-label="Settings">
          {link("settings", "/settings", "Settings", S && !(S.llm.ready && S.apps.length > 0) ? <em className="navwarn" title={!S.apps.length ? "No data yet" : "No model set up"}>!</em> : null)}
        </nav>
        <div className="sbgrip" title="Drag to resize · double-click to reset" onPointerDown={drag} onDoubleClick={() => save({ ...prefs, w: SBW.def })} />
      </aside>
      <div className="sbshade" hidden={!(drawer || (mid && midOpen))} onClick={close} />
    </>
  );
}

// ---------- Page header parts ----------
// The phone menu button (the sidebar is a drawer there).
export const MenuBtn = () => <button className="sbopen keep" aria-label="Menu" onClick={() => setDrawer(true)}>☰</button>;
// Data status in the sidebar, above Settings: how many apps and how fresh (links to Settings when it's there).
function DataStatus() {
  const s = useStore(), S = s.S;
  if (!S) return null;
  const r = S.recent, fresh = r?.lastChecked && Date.now() - +new Date(r.lastChecked) < 7 * 864e5;
  const line2 = s.busy ? (s.progressText || "Updating…") : r.lastChecked ? `updated ${ago(r.lastChecked)}` : "not checked yet";
  const body = <><i className={"dot " + (s.busy ? "busy" : fresh ? "fresh" : "")} /><span className="sbst"><b>{fmt(S.apps.length)} App Store apps</b><small>{line2}</small></span></>;
  const title = `${fmt(S.apps.length)} App Store apps · ${line2}`;
  return S.readOnly ? <div className="sbstatus" id="dataPill" title={title}>{body}</div>
    : <Link className="sbstatus keep" id="dataPill" href="/settings" title={title + " · Settings: data checks, store country, model"}>{body}</Link>;
}
// Hosted copy only: a quiet note at the bottom, hidden for good once dismissed (this browser).
function ReadOnlyNote() {
  const s = useStore(), S = s.S;
  const [gone, setGone] = useState(true);
  useEffect(() => { try { setGone(localStorage.getItem("starwedge.roNote") === "1"); } catch { setGone(false); } }, []);
  if (!S?.readOnly || gone) return null;
  const at = S.recent.lastChecked ? new Date(S.recent.lastChecked).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "–";
  return (
    <div className="ronote" role="status">Read-only demo · data from {at} · <a href="https://github.com/TedTes/starwedge" target="_blank" rel="noopener">run your own</a>
      <button className="keep" aria-label="Dismiss" onClick={() => { setGone(true); try { localStorage.setItem("starwedge.roNote", "1"); } catch { /* ignore */ } }}>×</button></div>);
}
// One row at the top of each page. Discover has a headline (title); the other pages lead with their count
// line, since the sidebar already names the page; on phones (sidebar hidden) phoneTitle names it.
export function PageHead({ title, phoneTitle, lead, children, search, searching }: { title?: React.ReactNode; phoneTitle?: React.ReactNode; lead?: React.ReactNode; info?: string; children?: React.ReactNode; search?: React.ReactNode; searching?: boolean }) {
  // Phones: the search is an icon in this bar; it slides open to a full-width field, and slides away again
  // when you scroll or tap elsewhere (what you typed stays applied; the icon is marked while a search is on).
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const y0 = window.scrollY;
    const onScroll = () => { if (Math.abs(window.scrollY - y0) > 30) setOpen(false); };
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement)?.closest?.(".msico")) setOpen(false); };
    const onSwipe = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const t = setTimeout(() => { window.addEventListener("scroll", onScroll, { passive: true }); window.addEventListener("wheel", onSwipe, { passive: true }); window.addEventListener("touchmove", onSwipe, { passive: true }); document.addEventListener("pointerdown", onDown); }, 350);
    return () => { clearTimeout(t); window.removeEventListener("scroll", onScroll); window.removeEventListener("wheel", onSwipe); window.removeEventListener("touchmove", onSwipe); document.removeEventListener("pointerdown", onDown); };
  }, [open]);
  useEffect(() => { if (!open) (box.current?.querySelector("input") as HTMLInputElement | null)?.blur(); }, [open]);
  return (
    <div className={"phead" + (title || lead || children ? "" : " bare") + (open ? " sopen" : "")}>
      <MenuBtn />
      <div className="pt">
        {title ? <h1>{title}</h1> : phoneTitle ? <h1 className="ponly">{phoneTitle}</h1> : null}
        {lead ? <span className="plead">{lead}</span> : null}
        {children ? <div className="pc">{children}</div> : null}
      </div>
      {search ? <>
        <button className={"msico keep" + (searching ? " active" : "")} aria-label="Search" aria-expanded={open} onClick={() => { setOpen(true); (box.current?.querySelector("input") as HTMLInputElement | null)?.focus({ preventScroll: true }); }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></button>
        <div className="msearch" ref={box} aria-hidden={!open} onKeyDown={(e) => { if (e.key === "Escape" || e.key === "Enter") setOpen(false); }}>{search}</div>
      </> : null}
    </div>
  );
}

// ---------- Filters ----------
export function FilterBar({ children }: { children?: React.ReactNode }) {
  const s = useStore(), S = s.S;
  const [pop, setPop] = useState<string | null>(null), [catMenu, setCatMenu] = useState(false);
  const [tight, setTight] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mq = matchMedia("(max-width:1180px)"); setTight(mq.matches); const on = () => setTight(mq.matches); mq.addEventListener("change", on);
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { setPop(null); setCatMenu(false); } };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setPop(null); };
    document.addEventListener("click", click); document.addEventListener("keydown", key);
    return () => { mq.removeEventListener("change", on); document.removeEventListener("click", click); document.removeEventListener("keydown", key); };
  }, []);
  if (!S) return <div className="criteria" />;
  const o = opts(), n = s.cats.size, q = s.query.trim();
  const two = (long: string, short: string) => <><span className="lg">{long}</span><span className="sh">{short}</span></>;
  const k = (v: number) => (v >= 1e6 ? v / 1e6 + "M" : v >= 1000 ? v / 1000 + "K" : String(v));
  const rng = (f: (v: number) => string) => (o.maxRatings == null ? `${f(o.minRatings)}+ ratings` : `${f(o.minRatings)}–${f(o.maxRatings)} ratings`);
  const sigLong = s.signal === "recent" ? (s.win ? `${pct(o.minLowShare)}+ of reviews in the last ${winText()} are ${starLabel()}` : `${pct(o.minLowShare)}+ of recent reviews are ${starLabel()}`) : `the average is ≤ ${o.maxStars.toFixed(2)}★`;
  const sigShort = s.signal === "recent" ? `${pct(o.minLowShare)}+ ${starLabel()}${s.win ? " · " + winShort() : ""}` : `≤ ${o.maxStars.toFixed(2)}★ avg`;
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
  const scoped = S.apps.filter((a: any) => (ws.length ? matchesQ(a, ws) : s.cats.has(a.category)));
  const nUndated = s.win && s.signal === "recent" ? undated().length : 0;
  const toggle = (id: string) => (e: React.MouseEvent) => { e.stopPropagation(); setPop(pop === id ? null : id); };
  const band = (i: number) => {
    if (i === s.bandLo - 1) s.bandLo = i; else if (i === s.bandHi + 1) s.bandHi = i;
    else if (i === s.bandLo && s.bandLo < s.bandHi) s.bandLo++; else if (i === s.bandHi && s.bandLo < s.bandHi) s.bandHi--;
    else s.bandLo = s.bandHi = i;
    changed();
  };
  const others = S.allCategories.filter((c: string) => !s.cats.has(c));
  return (
    <div className="criteria" ref={ref}>
      <span className="crlabel" title="These filters decide which apps count, so they change the niches, their scores and what Analyze reads.">Filters</span>
      <div className="sentence" id="sentence">
        {q ? <span className="allcats" title="Search covers every category">All categories</span> : (
          <span className="dd"><button className="tok" onClick={toggle("scope")}>{`${n} categor${n === 1 ? "y" : "ies"}`}</button>
            <div className="pop" id="popScope" hidden={pop !== "scope"} onClick={(e) => e.stopPropagation()}><div className="ptitle">Categories</div><div className="chips">
              {S.categories.map((c: string) => <span className="chip" key={c}>{c}<button className="x" title={`Remove ${c}`} aria-label={`Remove ${c}`} onClick={async () => { await fetch("/api/categories/remove", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: c }) }); await load(); }}>×</button></span>)}
              <span className="chip add" onClick={() => setCatMenu(!catMenu)}>+ Add category</span>
              <div className="menu" hidden={!catMenu}><div className="hint">Fetches its top apps and checks their recent reviews (free, ~2–3 min)</div>
                {others.map((c: string) => <button key={c} onClick={() => { setCatMenu(false); setPop(null); void run("/api/categories/add", { name: c }); }}>{c}</button>)}</div>
            </div></div></span>)}
        {" "}<span className="fw">with</span>{" "}
        <span className="dd"><button className="tok" onClick={toggle("ratings")}>{two(rng(fmt), rng(k))}</button>
          <div className="pop" id="popRatings" hidden={pop !== "ratings"} onClick={(e) => e.stopPropagation()}><div className="ptitle">Number of ratings</div><div className="bands">
            {BANDS.map(([a, b], i) => { const cnt = scoped.filter((x: any) => x.ratingCount >= a && (b == null || x.ratingCount < b)).length;
              return <button key={i} className={i >= s.bandLo && i <= s.bandHi ? "on" : ""} onClick={() => band(i)}><span>{b == null ? fmt(a) + "+" : fmt(a) + " – " + fmt(b)}</span><small>{fmt(cnt)} apps</small></button>; })}
          </div><p className="muted small">Pick one range, or click a neighbour to widen it. Apps under 20 ratings rarely have enough recent reviews to score.</p></div></span>
        {" "}<span className="fw">where</span>{" "}
        <span className="dd"><button className="tok" title={sigLong} onClick={toggle("signal")}>{two(sigLong, sigShort)}</button>
          <div className="pop" hidden={pop !== "signal"} onClick={(e) => e.stopPropagation()}>
            <div className="ptitle">Measure by</div>
            <span className="seg">{[["recent", "Recent reviews"], ["stars", "Average stars"]].map(([v, l]) => (
              <button key={v} className={s.signal === v ? "on" : ""} disabled={v === "recent" && !S.recent.checked} title={v === "recent" && !S.recent.checked ? "Click 'Check recent reviews' first" : ""} onClick={() => { s.signal = v as any; changed(); }}>{l}</button>))}</span>
            <div id="thrRecentBox" hidden={s.signal !== "recent"}>
              <div className="prow"><span>Stars that count</span><span className="starpick">{[1, 2, 3, 4, 5].map((v) => (
                <button key={v} className={s.stars.includes(v) ? "on" : ""} onClick={() => { const nx = s.stars.includes(v) ? s.stars.filter((x) => x !== v) : [...s.stars, v].sort(); if (nx.length) { s.stars = nx; changed(); } }}>{v}★</button>))}</span></div>
              <div className="prow"><span>Reviews from</span><span className="seg wins">{[[0, "All", "All of each app's recent reviews (its latest 50, or up to 200 for busy apps), however old"], [30, "30 d", "Last 30 days"], [90, "90 d", "Last 90 days"], [180, "6 mo", "Last 6 months"], [365, "1 yr", "Last year"]].map(([w, l, t]) => (
                <button key={w} title={t as string} className={s.win === w ? "on" : ""} onClick={() => { s.win = w as number; changed(); }}>{l}</button>))}</span></div>
              {nUndated ? <p className="note warn-note">{fmt(nUndated)} app{nUndated === 1 ? " here was" : "s here were"} checked before review dates were kept, so {nUndated === 1 ? "it's" : "they're"} left out. <button className="linkbtn" onClick={() => { setPop(null); void run("/api/recent", { ids: undated() }, { step: "filter" }); }}>Check {nUndated === 1 ? "it" : "them"} again</button> (free, about {Math.max(1, Math.round(nUndated * 5 / 60))} min; the list fills in as it goes).</p> : null}
              <div className="prow">At least <input type="range" min="0.05" max="0.95" step="0.05" value={s.minLow} onChange={(e) => { s.minLow = +e.target.value; changed(); }} /> <b>{pct(s.minLow)}</b> of <span>{s.win ? "reviews in that time" : "recent reviews"}</span> are <b>{starLabel()}</b></div>
              <p className="note warn-note" hidden={isLowOnly() || S.recent.withHist > 0}>Other star ranges need the full breakdown of recent reviews. Re-check recent reviews in Settings (free; roughly 5 seconds per app, since Apple limits the pace).</p>
            </div>
            <div className="prow" hidden={s.signal !== "stars"}>At most <input type="range" min="2.5" max="4.8" step="0.05" value={s.maxStars} onChange={(e) => { s.maxStars = +e.target.value; changed(); }} /> <b>{s.maxStars.toFixed(2)}</b> stars on average</div>
            <p className="note">{s.signal === "recent"
              ? (s.win ? `Share of ${starLabel()} among each app's reviews from the last ${winText()}. Apps with fewer than ${10} reviews in that time are left out.`
                : isLowOnly() ? "Share of 1–2★ in each app's checked reviews (latest 50; up to 200 for busy apps), however old. Typical for popular apps: ~40%." : `Share of ${starLabel()} in each app's checked reviews (latest 50; up to 200 for busy apps), however old.`)
              : "Lifetime App Store average. Inflated: the median popular app has ~4.75★."}</p>
          </div></span>
      </div>
      {children ? <div className="crright">{children}</div> : null}
    </div>
  );
}

// Search box for the filters (Discover, All apps): searches every category, and can add apps from the App Store.
export function SearchBox({ mobile }: { mobile?: boolean }) {
  const s = useStore(), q = s.query.trim();
  return (
    <div className="hsearch">
      <input id={mobile ? undefined : "q"} type="search" placeholder="Search apps: ai, notes, vpn…" autoComplete="off" aria-label="Search apps" value={s.query} onChange={(e) => { s.query = e.target.value; changed(); }} />
      <button className="ghost small" id={mobile ? undefined : "storeSearch"} data-store="1" hidden={!q} title={`Searches the App Store for “${q}”. Adds matching apps that aren't in your data yet, then checks their recent reviews. Free, about a minute.`} onClick={() => run("/api/search", { term: q }, { step: "filter" })}>+<span className="lg"> App Store</span></button>
    </div>
  );
}
// Search within one page's list (New, Neglected): name, developer, niche or category.
export const listMatch = (a: any, q: string) => { const ws = q.trim().toLowerCase().split(/\s+/).filter(Boolean); const hay = `${a.name} ${a.dev || ""} ${a.job || ""} ${a.category || ""}`.toLowerCase(); return ws.every((w) => hay.includes(w)); };
export function ListSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <div className="hsearch"><input type="search" placeholder="Search name, developer, niche…" autoComplete="off" aria-label="Search this list" value={value} onChange={(e) => onChange(e.target.value)} /></div>;
}

// ---------- Bottom bar: Analyze, or a running job ----------
function ActionBar() {
  const s = useStore(), S = s.S;
  if (!S) return null;
  const nx = nextAction(), analyzing = s.tab === "niche" && (s.nicheSec === "overview" || s.nicheSec === "analysis") && !s.busy && !s.failedStep && !nx.disabled && nx.analyze;
  const show_ = ((s.tab === "discover" || s.tab === "filter") && !nx.disabled && !nx.analyze) || analyzing || !!s.busy || !!s.failedStep;
  const names = analyzing ? nicheApps(s.chosen!).filter((a: any) => s.picked.has(a.id)).map((a: any) => shortName(a.name)) : [];
  return (
    <div className={"actionbar" + (analyzing ? " analyze" : "")} id="actionbar" hidden={!show_}>
      <div className="actinfo"><div className="ai1">{analyzing ? `${cap(s.chosen!)}: ${names.join(", ")}` : ""}</div>
        <div className="ai2"><span>{s.signal === "recent" && s.win ? `Reviews from the last ${winText()}` : "Each app's recent reviews"}</span>
          <label title="Finds each app on Google Play by name and developer and adds its newest reviews (up to 500). Uses an unofficial library: if Google changes its pages, Analyze goes on with App Store reviews only."><input type="checkbox" className="keep" checked={s.withPlay} onChange={(e) => setOption("withPlay", e.target.checked)} /> + Google Play reviews</label>
          <label title="Reads the same apps' reviews in other App Store countries (up to 100 more per app and country). A problem raised in several countries is confirmed, not one market's quirk. Free."><input type="checkbox" className="keep" checked={s.withAbroad} onChange={(e) => setOption("withAbroad", e.target.checked)} /> + <span>{ABROAD.filter((c) => c !== S.country).map(srcName).join(", ")}</span></label></div></div>
      <div className="act">
        <span className="actctl" hidden={!(s.busy || s.failedStep)}><span className="tlink" onClick={() => { s.logOpen = !s.logOpen; bump(); }}>log</span><span className="tstop" style={{ display: s.busy ? "inline-block" : "none" }} onClick={stopJob}>■ Stop</span></span>
        <button className={"nextbtn" + (s.busy ? " running" : "") + (nx.setup && !s.busy ? " setup" : "")} disabled={!s.busy && !!nx.disabled} title={nx.title || ""} onClick={() => { if (!s.busy) nx.run?.(); }}>
          <span>{s.busy ? (s.progressText || "Running…") : s.flashText || nx.label}</span><small>{s.busy || s.flashText ? "" : nx.cap || ""}</small>
          <i className={"abar" + (s.busy && s.progress == null ? " indet" : "")} style={{ width: s.busy && s.progress != null ? (s.progress * 100).toFixed(1) + "%" : s.busy ? undefined : "0" }} /></button>
      </div>
    </div>
  );
}

function LogPop() {
  const s = useStore();
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 1e9; });
  return <div className="logpop" hidden={!s.logOpen}><div className="lp-head"><b>{s.jobName}</b><span className="x2" title="Close" onClick={() => { s.logOpen = false; bump(); }}>×</span></div><pre ref={ref}>{s.jobLog}</pre></div>;
}

// ---------- The reviews behind a number ----------
function Evidence() {
  const s = useStore(), ev = s.ev;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape" && st.ev) closeEvidence(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  const r = s.viewRun, runMeta = (s.S?.runs || []).find((x: any) => x.id === r?.runId);
  const appName = (id: string) => { const a = s.S?.apps.find((x: any) => x.id === id) || runMeta?.apps.find((x: any) => x.id === id); return a ? shortName(a.name) : id; };
  return (
    <>
      <div className="drawer" hidden={!ev} role="dialog" aria-labelledby="evTitle"><div className="dhead"><div><b id="evTitle">{ev?.title}</b><div className="muted">{ev?.sub}</div></div><button className="sbbtn keep" aria-label="Close" onClick={closeEvidence}>×</button></div>
        <div id="evList">{ev?.reviews ? (ev.reviews.length ? ev.reviews.map((v: any, i: number) => (
          <div className="rev" key={i}><div className="rmeta"><span className="stars" aria-label={`${v.rating} stars`}>{"★".repeat(v.rating)}<span style={{ color: "#e4e4e7" }}>{"★".repeat(5 - v.rating)}</span></span><span>{appName(v.appId)}</span>{v.date ? <span>{new Date(v.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span> : null}<span className="src">{v.source === "play" ? "Google Play" : "App Store" + (v.country ? " " + srcName(v.country) : "")}</span></div>
            {v.title ? <div className="rt">{v.title}</div> : null}<p>{v.text}</p>
            {v.request || v.who ? <div className="note2">{v.request ? `Asks for: ${v.request}` : ""}{v.request && v.who ? " · " : ""}{v.who ? `Says they're: ${v.who}` : ""}</div> : null}</div>)) : <p className="muted">No reviews.</p>) : null}</div></div>
      <div className="sbshade" id="evShade" hidden={!ev} onClick={closeEvidence} />
    </>
  );
}

// Touch screens have no hover: tapping something with a hover note shows the note.
function TapTip() {
  const [tip, setTip] = useState<{ text: string; left: number; top: number } | null>(null);
  useEffect(() => {
    if (!matchMedia("(hover: none)").matches) return;
    const click = (e: MouseEvent) => {
      const el = (e.target as Element).closest("[title]") as HTMLElement | null;
      if (!el || el.closest("button,a,input,select,label,[data-ev],[data-next]") || !el.title) { setTip(null); return; }
      const b = el.getBoundingClientRect(), w = Math.min(320, innerWidth * 0.9);
      setTip({ text: el.title, left: Math.max(8, Math.min(innerWidth - w - 8, b.left)), top: b.bottom + 8 + 120 > innerHeight ? b.top - 130 : b.bottom + 8 });
    };
    const scroll = () => setTip(null);
    document.addEventListener("click", click, true); addEventListener("scroll", scroll, { passive: true });
    return () => { document.removeEventListener("click", click, true); removeEventListener("scroll", scroll); };
  }, []);
  return <div className="tip" hidden={!tip} style={tip ? { left: tip.left, top: tip.top } : undefined}>{tip?.text}</div>;
}

// The old grey tip boxes were removed.
export function Howto(_: { k: string; children: React.ReactNode }) { return null; }

// ---------- The whole frame ----------
export default function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter(), path = usePathname();
  const s = useStore(), S = s.S;
  useEffect(() => { setNavigate((p, replace) => (replace ? router.replace(p) : router.push(p))); }, [router]);
  useEffect(() => { void load(); }, []);
  useEffect(() => { document.body.classList.toggle("sbon", s.drawer); }, [s.drawer]);
  useEffect(() => { setDrawer(false); }, [path]);
  return (
    <>
      <Sidebar />
      <main>
        <LogPop />
        {S ? children : <div className="phead"><MenuBtn /><div className="pt"><span className="plead">Loading…</span></div></div>}
        <Evidence />
        <TapTip />
        <ActionBar />
        <ReadOnlyNote />
      </main>
    </>
  );
}
export { derive, fmt, pct, show };

// Every /api/… request: the page's state and jobs, saved analyses, the read API (/api/v1/…) and changes (POST).
import { ready, state, resultView, evidence, job, action, isAdmin, limited } from "@/lib/server-core.ts";
import { readRun } from "@/lib/runs.ts";
import * as api from "@/lib/api.ts";
import { json, ipOf } from "@/lib/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, { params }: Ctx) {
  await ready();
  const p = (await params).path.join("/"), q = new URL(req.url).searchParams;
  if (p === "state") return json(state(), 200, true);
  if (p === "job") return json(job());
  if (p === "evidence") {
    try { return json(evidence(q.get("kind") || "", q.get("key") || "", q.get("run"))); }
    catch (e) { return json({ error: (e as Error).message }, 404); }
  }
  if (p === "run") {
    try { const id = q.get("id") || ""; return json(resultView({ ...readRun(id).labelled, runId: id })); }
    catch (e) { return json({ error: (e as Error).message }, 404); }
  }
  if (p.startsWith("v1/")) {
    if (limited(ipOf(req))) return json({ error: "Too many requests. Try again in a minute." }, 429);
    const list = (k: string) => q.get(k)?.split(",").map((x) => x.trim()).filter(Boolean);
    const num = (k: string) => (q.get(k) == null || q.get(k) === "" ? undefined : Number(q.get(k)));
    const f = { categories: list("categories"), minRatings: num("minRatings"), maxRatings: num("maxRatings"),
      minShare: num("minSharePct") == null ? undefined : num("minSharePct")! / 100, window: num("windowDays"), stars: list("stars")?.map(Number) };
    const sort = (q.get("sort") || undefined) as any;
    switch (p.slice(3)) {
      case "status": return json(api.status(), 200, true);
      case "niches": return json(api.niches({ ...f, limit: num("limit") }), 200, true);
      case "new": return json(api.newApps({ limit: num("limit"), sort, stars: f.stars }), 200, true);
      case "neglected": return json(api.neglectedApps({ limit: num("limit"), sort, stars: f.stars }), 200, true);
      case "niche": return json(api.nicheOverview(q.get("name") || "", f), 200, true);
      case "analysis": return json(api.analysis(q.get("niche") || "", q.get("run") || undefined), 200, true);
      case "reviews": return json(await api.reviews({ appId: q.get("appId") || undefined, niche: q.get("niche") || undefined, stars: f.stars, days: num("days"), contains: q.get("contains") || undefined, limit: num("limit") }), 200, true);
    }
    return json({ error: "Unknown endpoint. Try /api/v1/status, niches, new, neglected, niche?name=, analysis?niche=, reviews?niche=" }, 404);
  }
  return json({ error: "not found" }, 404);
}

export async function POST(req: Request, { params }: Ctx) {
  await ready();
  if (!isAdmin(req.headers.get("authorization"))) return json({ error: "This is a read-only copy." }, 403);
  let b: any = {};
  try { b = await req.json(); } catch { /* empty body */ }
  try {
    const [status, data] = await action("/api/" + (await params).path.join("/"), b);
    return json(data, status);
  } catch (e) { return json({ error: (e as Error).message }, 500); }
}

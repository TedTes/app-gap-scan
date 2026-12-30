// A one-page brief of a saved analysis (/brief?run=…).
import { ready } from "@/lib/server-core.ts";
import { renderBrief } from "@/lib/brief.ts";
import { readRun } from "@/lib/runs.ts";
import { loadOr } from "@/lib/util.ts";
import { html, text } from "@/lib/http.ts";
import type { App } from "@/lib/types.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  await ready();
  try { return html(renderBrief(readRun(new URL(req.url).searchParams.get("run") || ""), loadOr<App[]>("apps.json", []))); }
  catch (e) { return text((e as Error).message, 404); }
}

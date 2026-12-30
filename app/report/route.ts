// The all-groups report.
import { ready } from "@/lib/server-core.ts";
import * as pipeline from "@/lib/pipeline.ts";
import { html } from "@/lib/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() { await ready(); return html(pipeline.report(() => {})); }

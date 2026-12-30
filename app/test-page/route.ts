// The test landing page for a niche (preview, or ?download=1 to save it).
import { ready } from "@/lib/server-core.ts";
import { loadTests, landingPage } from "@/lib/tests.ts";
import { html, text } from "@/lib/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  await ready();
  const q = new URL(req.url).searchParams, kit = loadTests()[q.get("job") || ""];
  if (!kit) return text("No test kit for this niche yet.", 404);
  return html(landingPage(kit), 200, q.get("download") ? { "content-disposition": `attachment; filename="${kit.job.replace(/[^\w]+/g, "-")}-landing.html"` } : {});
}

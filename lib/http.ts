// Small helpers for the Next.js route handlers.
import { PUBLIC } from "./server-core.ts";

export const json = (data: unknown, status = 200, cache = false) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...(cache && PUBLIC ? { "cache-control": "public, s-maxage=300, stale-while-revalidate=3600" } : {}) } });
export const html = (body: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...extra } });
export const text = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
export const ipOf = (req: Request) => (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "local").split(",")[0].trim();

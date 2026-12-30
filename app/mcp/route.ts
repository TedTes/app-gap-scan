// MCP for agents: the read-only tools over Streamable HTTP (stateless: a fresh server per request).
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildServer } from "@/lib/mcp.ts";
import { ready, limited } from "@/lib/server-core.ts";
import { json, ipOf } from "@/lib/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  if (limited(ipOf(req))) return json({ error: "Too many requests. Try again in a minute." }, 429);
  await ready();
  const server = buildServer({ local: false });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try { return await transport.handleRequest(req); }
  finally { void transport.close(); void server.close(); }
}
export const GET = () => json({ error: "Use POST (MCP Streamable HTTP)." }, 405);

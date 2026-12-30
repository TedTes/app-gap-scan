// Local MCP server: npm run -s mcp (stdio). Add it to Claude Desktop / Claude Code (see README).
// Read tools work on their own; start_job, analyze_niche and job_status need `npm run ui` running.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

// Agents start this from any folder: point the store at this project's data/ before loading it.
process.env.STARWEDGE_DATA ||= path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const { buildServer } = await import("../lib/mcp.ts");
const { store } = await import("../lib/store.ts");

await store.init();
const server = buildServer({ local: true, uiUrl: process.env.STARWEDGE_URL || `http://127.0.0.1:${process.env.PORT || 4321}` });
await server.connect(new StdioServerTransport());

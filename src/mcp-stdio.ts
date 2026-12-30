// Local MCP server: npm run -s mcp (stdio). Add it to Claude Desktop / Claude Code (see README).
// Read tools work on their own; start_job, analyze_niche and job_status need `npm run ui` running.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./mcp.ts";
import { store } from "./store.ts";

await store.init();
const server = buildServer({ local: true, uiUrl: process.env.STARWEDGE_URL || `http://127.0.0.1:${process.env.PORT || 4321}` });
await server.connect(new StdioServerTransport());

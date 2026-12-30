// Starwedge as MCP tools, for agents (Claude Desktop, Claude Code, Cursor…).
// The same tools run two ways:
//   - local:  npm run mcp  (stdio). Read tools, plus tools that start jobs on your running `npm run ui`.
//   - hosted: POST /mcp on the server. Read tools only.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as api from "./api.ts";

const text = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 1) }] });
const READ = { readOnlyHint: true, openWorldHint: false };

const filters = {
  categories: z.array(z.string()).optional().describe("App Store categories, e.g. [\"Productivity\", \"Utilities\"]. Default: the categories collected."),
  minRatings: z.number().int().optional().describe("Only apps with at least this many ratings (default 20000)."),
  maxRatings: z.number().int().optional().describe("Only apps with fewer ratings than this. Use it to skip giants."),
  minSharePct: z.number().min(0).max(100).optional().describe("Only apps whose recent reviews are at least this % unhappy (1–2★). Default 60. "
    + "This picks which apps make a niche show up; the niche's best app is judged over all its collected apps either way."),
  windowDays: z.union([z.literal(0), z.literal(30), z.literal(90), z.literal(180), z.literal(365)]).optional()
    .describe("Count reviews from the last N days (default 90). 0 = every checked review. 30 is noisy: few apps get 10+ reviews a month."),
};
const toFilters = (a: any): api.Filters => ({ categories: a.categories, minRatings: a.minRatings, maxRatings: a.maxRatings,
  minShare: a.minSharePct == null ? undefined : a.minSharePct / 100, window: a.windowDays });

export function buildServer({ local = false, uiUrl = "http://127.0.0.1:4321" } = {}) {
  const s = new McpServer({ name: "starwedge", version: "1.0.0" }, {
    instructions: "Starwedge finds App Store niches where many users are unhappy right now, from recent 1–2★ reviews. "
      + "Start with data_status, then find_niches (or new_apps / neglected_apps). Use niche_overview for one niche, "
      + "latest_analysis for what its users complain about and what a newcomer could do, and get_reviews to read the evidence yourself. "
      + "Numbers come only from apps Starwedge has collected (top charts and searches), not the whole App Store. "
      + "Review texts exist only for apps re-checked recently or analyzed; if get_reviews is empty, say so rather than guessing why users are unhappy.",
  });

  s.registerTool("data_status", { title: "What data there is", annotations: READ,
    description: "How many apps are collected, when reviews were last checked, which categories, how many analyses. Call this first." },
    async () => text(api.status()));

  s.registerTool("find_niches", { title: "Find niches", annotations: READ,
    description: "Niches ranked by Opening score (0–100): many unhappy reviews a month, a best app that is still disliked, money (top-grossing), "
      + "and people wanting to switch. A niche appears when some of its apps pass the filters; bestApp is the least-hated credible app "
      + "(1,000+ ratings) among ALL collected apps in the niche. weakEvidence = fewer than 3 passing apps.",
    inputSchema: { ...filters, limit: z.number().int().min(1).max(100).optional().describe("How many niches (default 25).") } },
    async (a) => text(api.niches({ ...toFilters(a), limit: a.limit })));

  s.registerTool("new_apps", { title: "New apps", annotations: READ,
    description: "Apps first released in the last 12 months, ranked by ratings gained per month since launch. A new app growing fast "
      + "means someone just proved demand; a high unhappy share too means room to do it better. early = under 3 months old. Ignores filters.",
    inputSchema: { limit: z.number().int().min(1).max(100).optional(), sort: z.enum(["pace", "newest", "unhappy", "ratings"]).optional() } },
    async (a) => text(api.newApps(a)));

  s.registerTool("neglected_apps", { title: "Neglected apps", annotations: READ,
    description: "Apps not updated for 12+ months that people still review (5+ reviews in 90 days): the users are still there, the developer isn't. "
      + "Candidates to replace, or to ask the developer about buying (contact is on the App Store page). Ignores filters.",
    inputSchema: { limit: z.number().int().min(1).max(100).optional(), sort: z.enum(["recent", "unhappy", "old", "ratings"]).optional() } },
    async (a) => text(api.neglectedApps(a)));

  s.registerTool("niche_overview", { title: "Niche overview", annotations: READ,
    description: "Everything about one niche: Opening score and its parts, unhappy reviews a month, 12-month trend, every app in it, saved analyses.",
    inputSchema: { niche: z.string().describe("Niche name as find_niches returns it, e.g. \"tv remote\"."), ...filters } },
    async (a) => text(api.nicheOverview(a.niche, toFilters(a))));

  s.registerTool("latest_analysis", { title: "Latest analysis", annotations: READ,
    description: "The saved analysis of a niche: its problems ranked by reviews, each with whatToDo (build = a feature to do better, "
      + "pricing = charge differently, table_stakes = must work but won't win users), a concrete move and effort; plus praise, "
      + "switching, feature requests and who's asking. Empty if the niche hasn't been analyzed.",
    inputSchema: { niche: z.string(), runId: z.string().optional().describe("A specific run from niche_overview.analyses; default the latest.") } },
    async (a) => text(api.analysis(a.niche, a.runId)));

  s.registerTool("get_reviews", { title: "Read reviews", annotations: READ,
    description: "Recent review texts for one app or a whole niche, newest first: the evidence behind the numbers. Filter by stars, days and words.",
    inputSchema: { appId: z.string().optional(), niche: z.string().optional(), stars: z.array(z.number().int().min(1).max(5)).optional().describe("Default all."),
      days: z.number().int().optional(), contains: z.string().optional().describe("Words that must all appear, e.g. \"price subscription\"."),
      limit: z.number().int().min(1).max(200).optional().describe("Default 40.") } },
    async (a) => text(await api.reviews(a)));

  if (local) {
    // Jobs run on your local Starwedge (npm run ui), one at a time, like the buttons in the page.
    const post = async (p: string, body: unknown = {}) => {
      try {
        const r = await fetch(uiUrl + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        return r.status === 409 ? { started: false, reason: "Another job is running. Check job_status." } : { started: r.ok };
      } catch { return { started: false, reason: `Starwedge isn't running at ${uiUrl}. Start it with npm run ui.` }; }
    };
    const JOB = { readOnlyHint: false, openWorldHint: true };
    s.registerTool("start_job", { title: "Start a data job", annotations: JOB,
      description: "Start a background job on your local Starwedge: recheck = refresh recent reviews (apps not checked this week; ~6 s per app), "
        + "grossing = top-grossing charts, watch = re-check watched niches, collect = refresh the top charts. Then poll job_status.",
      inputSchema: { kind: z.enum(["recheck", "grossing", "watch", "collect"]) } },
      async (a) => text(await post({ recheck: "/api/recent", grossing: "/api/grossing", watch: "/api/watch", collect: "/api/collect" }[a.kind])));
    s.registerTool("analyze_niche", { title: "Analyze a niche", annotations: JOB,
      description: "Run a new analysis of a niche (reads its apps' recent reviews and labels them with the model set up in Starwedge; costs model tokens). "
        + "Takes a few minutes: poll job_status, then call latest_analysis.",
      inputSchema: { niche: z.string(), appIds: z.array(z.string()).optional().describe("Default: the niche's apps that pass the filters, up to 8."),
        days: z.number().int().optional().describe("Only reviews from the last N days (default 90).") } },
      async (a) => {
        let ids = a.appIds;
        if (!ids?.length) { const o: any = api.nicheOverview(a.niche); ids = (o.apps || []).filter((x: any) => x.passesFilters).slice(0, 8).map((x: any) => x.id); }
        if (!ids?.length) return text({ started: false, reason: "No apps in that niche pass the filters; pass appIds." });
        return text(await post("/api/analyze", { job: a.niche.trim().toLowerCase(), appIds: ids, stars: [1, 2], days: a.days ?? 90 }));
      });
    s.registerTool("job_status", { title: "Job status", annotations: READ, description: "The running or last job on your local Starwedge, with its last log lines." },
      async () => {
        try { const j = await (await fetch(uiUrl + "/api/job")).json(); return text({ running: j.running, name: j.name, error: j.error, stopped: j.stopped, log: j.log.slice(-8) }); }
        catch { return text({ error: `Starwedge isn't running at ${uiUrl}.` }); }
      });
  }
  return s;
}

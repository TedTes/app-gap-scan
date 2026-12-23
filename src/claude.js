import { MODEL } from "./config.js";
import { sleep } from "./util.js";

// Minimal Claude Messages API call. The key comes only from the environment.
export async function ask(system, user, { maxTokens = 4000 } = {}) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set. See README, step 'Add your Claude key'.");
  for (let i = 1; i <= 4; i++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * i); continue; }
    const body = await res.json();
    if (!res.ok) throw new Error(`Claude API ${res.status}: ${body?.error?.message || JSON.stringify(body)}`);
    return { text: body.content.filter((c) => c.type === "text").map((c) => c.text).join(""), usage: body.usage };
  }
  throw new Error("Claude API kept failing after retries.");
}

// Pull the first JSON array/object out of the model's reply.
export function parseJSON(text) {
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf("]"), text.lastIndexOf("}"));
  if (start < 0 || end < start) throw new Error("No JSON in model reply");
  return JSON.parse(text.slice(start, end + 1));
}

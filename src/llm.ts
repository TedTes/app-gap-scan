// Any LLM: Anthropic's API, or any OpenAI-compatible API (OpenAI, Gemini, OpenRouter, Groq, Ollama).
// Keys come from environment variables, or from the UI for this session only (kept in memory, never saved).
import fs from "node:fs";
import path from "node:path";
import { sleep } from "./util.ts";

export interface Usage { input_tokens: number; output_tokens: number }
export type ProviderId = "anthropic" | "openai" | "gemini" | "openrouter" | "groq" | "ollama";

interface Provider {
  id: ProviderId;
  label: string;
  keyEnv?: string;                 // env var holding the key (none for Ollama)
  modelEnv: string;                // env var for the default model
  defaultModel?: string;           // only where we know a current model name
  kind: "anthropic" | "openai";
  baseUrl: string;
}

export const PROVIDERS: Provider[] = [
  { id: "anthropic", label: "Anthropic (Claude)", keyEnv: "ANTHROPIC_API_KEY", modelEnv: "CLAUDE_MODEL", defaultModel: "claude-sonnet-5-6", kind: "anthropic", baseUrl: "https://api.anthropic.com/v1" },
  { id: "openai", label: "OpenAI", keyEnv: "OPENAI_API_KEY", modelEnv: "OPENAI_MODEL", kind: "openai", baseUrl: "https://api.openai.com/v1" },
  { id: "gemini", label: "Google Gemini", keyEnv: "GEMINI_API_KEY", modelEnv: "GEMINI_MODEL", kind: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "openrouter", label: "OpenRouter", keyEnv: "OPENROUTER_API_KEY", modelEnv: "OPENROUTER_MODEL", kind: "openai", baseUrl: "https://openrouter.ai/api/v1" },
  { id: "groq", label: "Groq", keyEnv: "GROQ_API_KEY", modelEnv: "GROQ_MODEL", kind: "openai", baseUrl: "https://api.groq.com/openai/v1" },
  { id: "ollama", label: "Ollama (local)", modelEnv: "OLLAMA_MODEL", kind: "openai", baseUrl: (process.env.OLLAMA_HOST || "http://localhost:11434") + "/v1" },
];

// Keys typed into the UI: this process only. Never written to disk, never sent back to the page.
const sessionKeys: Partial<Record<ProviderId, string>> = {};
export function setSessionKey(id: ProviderId, key: string): void {
  if (key) sessionKeys[id] = key.trim(); else delete sessionKeys[id];
}
const keyFor = (p: Provider) => sessionKeys[p.id] || (p.keyEnv ? process.env[p.keyEnv] : undefined);

// The chosen provider and model are saved in data/settings.json (no keys there).
const SETTINGS = path.resolve("data/settings.json");
const readSettings = (): any => (fs.existsSync(SETTINGS) ? JSON.parse(fs.readFileSync(SETTINGS, "utf8")) : {});

export function current(): { provider: Provider; model: string } {
  const s = readSettings().llm || {};
  const envProvider = process.env.LLM_PROVIDER as ProviderId | undefined;
  const firstReady = PROVIDERS.find((p) => p.id !== "ollama" && keyFor(p));
  const provider = PROVIDERS.find((p) => p.id === (s.provider || envProvider)) || firstReady || PROVIDERS[0];
  const model = (s.provider === provider.id && s.model) || process.env[provider.modelEnv] || provider.defaultModel || "";
  return { provider, model };
}

export function choose(id: ProviderId, model: string): void {
  const s = readSettings();
  s.llm = { provider: id, model: model.trim() };
  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  fs.writeFileSync(SETTINGS, JSON.stringify(s, null, 2));
}

// What the UI may know: which providers are usable and where the key comes from. Never the key itself.
export function status() {
  const { provider, model } = current();
  return {
    provider: provider.id, model, label: provider.label,
    ready: isReady(),
    providers: PROVIDERS.map((p) => ({
      id: p.id, label: p.label, keyEnv: p.keyEnv ?? null,
      key: p.id === "ollama" ? "none needed" : sessionKeys[p.id] ? "session" : p.keyEnv && process.env[p.keyEnv] ? "env" : "missing",
      defaultModel: process.env[p.modelEnv] || p.defaultModel || "",
    })),
  };
}

export function isReady(): boolean {
  const { provider, model } = current();
  return !!model && (provider.id === "ollama" || !!keyFor(provider));
}

export async function ask(system: string, user: string, { maxTokens = 4000 } = {}): Promise<{ text: string; usage: Usage }> {
  const { provider, model } = current();
  const key = keyFor(provider);
  if (provider.id !== "ollama" && !key) throw new Error(`No API key for ${provider.label}. Set ${provider.keyEnv} or add a key in the page.`);
  if (!model) throw new Error(`No model chosen for ${provider.label}. Pick one in the page or set ${provider.modelEnv}.`);

  for (let i = 1; i <= 4; i++) {
    const res = provider.kind === "anthropic"
      ? await fetch(`${provider.baseUrl}/messages`, {
          method: "POST",
          headers: { "x-api-key": key!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
        })
      : await fetch(`${provider.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
          body: JSON.stringify({
            model,
            messages: [{ role: "system", content: system }, { role: "user", content: user }],
            ...(provider.id === "openai" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
          }),
        });
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * i); continue; }
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${provider.label} ${res.status}: ${body?.error?.message || JSON.stringify(body).slice(0, 300)}`);
    if (provider.kind === "anthropic") {
      const text = (body.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
      return { text, usage: body.usage };
    }
    return {
      text: body.choices?.[0]?.message?.content ?? "",
      usage: { input_tokens: body.usage?.prompt_tokens ?? 0, output_tokens: body.usage?.completion_tokens ?? 0 },
    };
  }
  throw new Error(`${provider.label} kept failing after retries.`);
}

// Pull the JSON array/object out of the model's reply.
export function parseJSON<T = any>(text: string): T {
  const clean = text.replace(/```(?:json)?/g, "");
  const start = clean.search(/[[{]/);
  const end = Math.max(clean.lastIndexOf("]"), clean.lastIndexOf("}"));
  if (start < 0 || end < start) throw new Error("No JSON in model reply");
  return JSON.parse(clean.slice(start, end + 1)) as T;
}

// Ask for JSON; if the reply doesn't parse, ask once more, more strictly.
// Smaller models break the format more often than large ones.
export async function askJSON<T = any>(system: string, user: string, opts: { maxTokens?: number } = {}): Promise<{ data: T; usage: Usage }> {
  const first = await ask(system, user, opts);
  try { return { data: parseJSON<T>(first.text), usage: first.usage }; }
  catch {
    const retry = await ask(system + "\nReply with valid JSON only. No prose, no code fences.", user, opts);
    return {
      data: parseJSON<T>(retry.text),
      usage: { input_tokens: first.usage.input_tokens + retry.usage.input_tokens, output_tokens: first.usage.output_tokens + retry.usage.output_tokens },
    };
  }
}

import fs from "node:fs";
import path from "node:path";

export const DATA = path.resolve("data");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function save(name, obj) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, name), JSON.stringify(obj, null, 2));
  console.log(`  saved data/${name}`);
}

export function load(name) {
  const p = path.join(DATA, name);
  if (!fs.existsSync(p)) throw new Error(`data/${name} not found. Run the earlier step first.`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export async function getJSON(url, { tries = 3 } = {}) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "app-gap-scan/1.0" } });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) return { ok: false, status: res.status };
      const text = await res.text();
      return { ok: true, status: res.status, json: JSON.parse(text) };
    } catch (e) {
      if (i === tries) return { ok: false, status: 0, error: String(e.message || e) };
      await sleep(1500 * i);
    }
  }
}

export const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

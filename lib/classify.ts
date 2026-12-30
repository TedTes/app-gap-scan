import { askJSON, type Usage } from "./llm.ts";
import type { ClassifiedApp, RankedApp } from "./types.ts";

// One call: is each app a real product people could switch away from,
// and what job does it do? Same wording for the same job, so apps group.
export async function classify(apps: RankedApp[]): Promise<{ classified: ClassifiedApp[]; usage: Usage }> {
  const system =
    "You sort App Store apps. For each app return:\n" +
    '- kind: "product" if users could switch to a competing app that does the same job; ' +
    '"companion" if it mainly gives access to one company\'s service, account, device, venue or a government process ' +
    "(banks, credit cards, airlines, gyms, TV providers, smart-home devices, visa or tax apps).\n" +
    '- job: 2-4 lowercase words for the job it does (e.g. "ai chat assistant", "ad blocker", "vpn", "habit tracker", ' +
    '"pdf editor"). Use exactly the same words for apps that do the same job.\n' +
    'Return JSON only: [{"id":"...","kind":"product","job":"ai chat assistant"}]';
  const input = apps.map((a) => ({ id: a.id, name: a.name, developer: a.developer, category: a.category, about: (a.blurb || "").slice(0, 160) }));
  const { data: rows, usage } = await askJSON<{ id: string; kind: string; job: string }[]>(system, JSON.stringify(input), { maxTokens: 8000 });
  if (!Array.isArray(rows)) throw new Error("The model didn't return a list of apps.");
  const byId = Object.fromEntries(rows.map((r) => [String(r.id), r]));
  const classified: ClassifiedApp[] = apps.map((a) => {
    const r = byId[a.id];
    return {
      ...a,
      kind: r?.kind === "companion" ? "companion" : r ? "product" : "unknown",
      job: (r?.job || "unclassified").toLowerCase().trim(),
    };
  });
  return { classified, usage };
}

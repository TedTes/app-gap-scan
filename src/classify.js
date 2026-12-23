import { ask, parseJSON } from "./claude.js";

// One call: is each app a real product people could switch away from,
// and what job does it do? Same wording for the same job, so apps group.
export async function classify(apps) {
  const system =
    "You sort App Store apps. For each app return:\n" +
    "- kind: \"product\" if users could switch to a competing app that does the same job; " +
    "\"companion\" if it mainly gives access to one company's service, account, device, venue or a government process " +
    "(banks, credit cards, airlines, gyms, TV providers, smart-home devices, visa or tax apps).\n" +
    "- job: 2-4 lowercase words for the job it does (e.g. \"ai chat assistant\", \"ad blocker\", \"vpn\", \"habit tracker\", " +
    "\"pdf editor\"). Use exactly the same words for apps that do the same job.\n" +
    'Return JSON only: [{"id":"...","kind":"product","job":"ai chat assistant"}]';
  const input = apps.map((a) => ({ id: a.id, name: a.name, developer: a.developer, category: a.category }));
  const { text, usage } = await ask(system, JSON.stringify(input), { maxTokens: 8000 });
  const byId = Object.fromEntries(parseJSON(text).map((r) => [String(r.id), r]));
  const classified = apps.map((a) => ({
    ...a,
    kind: byId[a.id]?.kind === "companion" ? "companion" : byId[a.id] ? "product" : "unknown",
    job: (byId[a.id]?.job || "unclassified").toLowerCase().trim(),
  }));
  return { classified, usage };
}

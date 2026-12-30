// One-time (or any time) copy of your local data/ folder into the Postgres database in DATABASE_URL.
// Existing rows with the same key are replaced. Usage: DATABASE_URL=… npm run db:push
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { DATA_ROOT } from "../lib/store.ts";

const url = process.env.DATABASE_URL;
if (!url) { console.error("Set DATABASE_URL first (e.g. your Neon connection string)."); process.exit(1); }
const sql = postgres(url, { max: 4, prepare: false, onnotice: () => {} });
await sql`create table if not exists kv (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`;
const files: string[] = [];
const walk = (dir: string) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".json")) files.push(p); } };
walk(DATA_ROOT);
let n = 0, bytes = 0;
for (const f of files) {
  const key = path.relative(DATA_ROOT, f).split(path.sep).join("/");
  if (key === "country.json") continue; // the hosted copy uses COUNTRY instead
  const text = fs.readFileSync(f, "utf8"); bytes += text.length;
  await sql`insert into kv (key, value, updated_at) values (${key}, ${sql.json(JSON.parse(text))}, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`;
  if (++n % 200 === 0) console.log(`  ${n}/${files.length}`);
}
console.log(`Copied ${n} files (${(bytes / 1e6).toFixed(1)} MB) into the database.`);
await sql.end();

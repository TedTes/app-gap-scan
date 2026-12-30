// Where Starwedge keeps its data. Two backends behind one small API:
//   - files (default): data/ on disk, exactly as before. Nothing to set up.
//   - Postgres: set DATABASE_URL (e.g. a Neon database). One table, kv(key, value jsonb).
// Keys are paths under data/: "apps.json", "ca/apps.json", "runs/<id>.json", "reviews/<appId>.json".
//
// The rest of the code reads and writes synchronously, so the Postgres backend loads every key into
// memory at start (init) and writes changes back in the background (flush waits for them).
// Review texts ("…reviews/…" keys) are too many to keep in memory: they are written straight through
// and read with getAsync.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// data/ next to the project (not the working folder), so `npm run mcp` started from anywhere finds it.
export const DATA_ROOT = process.env.STARWEDGE_DATA || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const COLD = /(^|\/)reviews\//;

export interface Store {
  readonly kind: "files" | "postgres";
  init(): Promise<void>;
  has(key: string): boolean;
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
  del(key: string): void;
  list(prefix: string): string[];
  getAsync<T>(key: string): Promise<T | undefined>;
  flush(): Promise<void>;
}

class FileStore implements Store {
  readonly kind = "files" as const;
  async init() {}
  private p(key: string) { return path.join(DATA_ROOT, key); }
  has(key: string) { return fs.existsSync(this.p(key)); }
  get<T>(key: string): T | undefined {
    const p = this.p(key);
    return fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, "utf8")) as T) : undefined;
  }
  set(key: string, value: unknown) {
    const p = this.p(key);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    // Write then rename, so a reader in another process (the MCP server) never sees half a file.
    const tmp = `${p}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, COLD.test(key) || key.includes("runs/") ? 0 : 2));
    fs.renameSync(tmp, p);
  }
  del(key: string) { try { fs.unlinkSync(this.p(key)); } catch { /* already gone */ } }
  list(prefix: string) {
    const dir = this.p(prefix);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.posix.join(prefix, f));
  }
  async getAsync<T>(key: string) { return this.get<T>(key); }
  async flush() {}
}

class PgStore implements Store {
  readonly kind = "postgres" as const;
  private sql: any;
  private mem = new Map<string, unknown>();
  private keys = new Set<string>();
  private dirty = new Map<string, unknown | typeof DELETED>();
  private timer: NodeJS.Timeout | null = null;
  private writing: Promise<void> = Promise.resolve();
  private ready: Promise<void> | null = null;
  constructor(private url: string) {}

  init() {
    return (this.ready ??= (async () => {
      const { default: postgres } = await import("postgres");
      this.sql = postgres(this.url, { max: 3, idle_timeout: 20, prepare: false, onnotice: () => {} });
      await this.sql`create table if not exists kv (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`;
      const rows = await this.sql`select key, value from kv where key !~ '(^|/)reviews/'`;
      for (const r of rows) { this.mem.set(r.key, r.value); this.keys.add(r.key); }
      for (const r of await this.sql`select key from kv where key ~ '(^|/)reviews/'`) this.keys.add(r.key);
    })());
  }
  has(key: string) { return this.keys.has(key); }
  get<T>(key: string) { return this.mem.get(key) as T | undefined; }
  set(key: string, value: unknown) {
    // Keep our own copy: callers often go on changing the object they saved.
    const copy = JSON.parse(JSON.stringify(value));
    this.keys.add(key);
    if (!COLD.test(key)) this.mem.set(key, copy);
    this.dirty.set(key, copy);
    // Big files (apps.json) are saved often during a re-check: write at most every 30 s.
    this.timer ??= setTimeout(() => { this.timer = null; void this.write(); }, COLD.test(key) ? 2000 : 30000);
  }
  del(key: string) { this.keys.delete(key); this.mem.delete(key); this.dirty.set(key, DELETED); this.timer ??= setTimeout(() => { this.timer = null; void this.write(); }, 2000); }
  list(prefix: string) { return [...this.keys].filter((k) => k.startsWith(prefix.endsWith("/") ? prefix : prefix + "/")); }
  async getAsync<T>(key: string) {
    if (this.mem.has(key)) return this.mem.get(key) as T;
    if (this.dirty.has(key) && this.dirty.get(key) !== DELETED) return this.dirty.get(key) as T;
    const rows = await this.sql`select value from kv where key = ${key}`;
    return rows[0]?.value as T | undefined;
  }
  private write() {
    const batch = [...this.dirty]; this.dirty.clear();
    this.writing = this.writing.then(async () => {
      for (const [key, value] of batch) {
        if (value === DELETED) await this.sql`delete from kv where key = ${key}`;
        else await this.sql`insert into kv (key, value, updated_at) values (${key}, ${this.sql.json(value)}, now())
          on conflict (key) do update set value = excluded.value, updated_at = now()`;
      }
    }).catch((e) => { console.error("  database write failed:", (e as Error).message); });
    return this.writing;
  }
  async flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.dirty.size) await this.write(); else await this.writing;
  }
}
const DELETED = Symbol("deleted");

export const store: Store = process.env.DATABASE_URL ? new PgStore(process.env.DATABASE_URL) : new FileStore();

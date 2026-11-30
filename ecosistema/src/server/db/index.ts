import "server-only";
import { env } from "cloudflare:workers";
import { readEnv } from "@/config/env";
import { migrations } from "./schema";
import { d1Adapter, type D1Like, type SqlDb, type SqlStatement } from "./sql";
import { buildSeed, seedStatements } from "./seed";

export type { SqlDb } from "./sql";

let override: SqlDb | null = null;
let ready: Promise<SqlDb> | null = null;

/** Solo pruebas: usa otra base (p. ej. node:sqlite en memoria). */
export function __setDbForTests(db: SqlDb | null): void {
  override = db;
  ready = null;
}

/**
 * Base de datos de la petición actual. En Cloudflare es el binding D1 `DB`.
 * La primera llamada de cada instancia aplica migraciones pendientes y, si
 * corresponde, siembra los datos de ejemplo.
 */
export function getDb(): Promise<SqlDb> {
  if (!ready) {
    const db = override ?? d1Adapter((env as unknown as { DB: D1Like }).DB);
    ready = prepare(db).catch((error) => {
      ready = null; // reintentar en la próxima petición
      throw error;
    });
  }
  return ready;
}

async function prepare(db: SqlDb): Promise<SqlDb> {
  await db.run(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`);
  const row = await db.first<{ value: string }>(`SELECT value FROM meta WHERE key = 'schema_version'`);
  let version = row ? Number(row.value) : 0;
  while (version < migrations.length) {
    const statements: SqlStatement[] = migrations[version]!.map((sql) => ({ sql }));
    version += 1;
    statements.push({ sql: `INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, params: [String(version)] });
    await db.batch(statements);
  }
  await seedOnce(db);
  return db;
}

/** Siembra los datos de ejemplo una sola vez (el INSERT funciona como candado entre instancias). */
async function seedOnce(db: SqlDb): Promise<void> {
  if (readEnv("SEED_DEMO") === "false") return;
  const lock = await db.run(`INSERT OR IGNORE INTO meta (key, value) VALUES ('demo_seeded', ?)`, new Date().toISOString());
  if (lock.changes !== 1) return;
  await db.batch(seedStatements(buildSeed(new Date())));
}

/* -------------------------- utilidades de filas -------------------------- */

export function json<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export const bool = (v: unknown) => v === 1 || v === true || v === "1";
export const nowIso = () => new Date().toISOString();
export const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

/** Placeholders "?, ?, ?" para cláusulas IN. */
export const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(", ");

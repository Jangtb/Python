/**
 * Capa SQL mínima. La aplicación solo habla con esta interfaz:
 * en Cloudflare la implementa D1; en las pruebas, node:sqlite.
 * Ambos son SQLite, así que el SQL es el mismo.
 */
export type SqlValue = string | number | null;
export type SqlParam = SqlValue | boolean | undefined;

export interface SqlStatement {
  sql: string;
  params?: SqlParam[];
}

export interface SqlDb {
  all<T = Record<string, SqlValue>>(sql: string, ...params: SqlParam[]): Promise<T[]>;
  first<T = Record<string, SqlValue>>(sql: string, ...params: SqlParam[]): Promise<T | null>;
  run(sql: string, ...params: SqlParam[]): Promise<{ changes: number }>;
  /** Ejecuta varias sentencias de forma atómica (todas o ninguna). */
  batch(statements: SqlStatement[]): Promise<{ changes: number }[]>;
}

export function normalizeParams(params: SqlParam[] = []): SqlValue[] {
  return params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));
}

/* ------------------------------- D1 ------------------------------- */

interface D1PreparedLike {
  bind(...values: unknown[]): D1PreparedLike;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface D1Like {
  prepare(sql: string): D1PreparedLike;
  batch(statements: D1PreparedLike[]): Promise<{ meta: { changes?: number } }[]>;
}

export function d1Adapter(d1: D1Like): SqlDb {
  const stmt = (sql: string, params?: SqlParam[]) => d1.prepare(sql).bind(...normalizeParams(params));
  return {
    async all<T>(sql: string, ...params: SqlParam[]) {
      return (await stmt(sql, params).all<T>()).results;
    },
    async first<T>(sql: string, ...params: SqlParam[]) {
      return stmt(sql, params).first<T>();
    },
    async run(sql: string, ...params: SqlParam[]) {
      const res = await stmt(sql, params).run();
      return { changes: res.meta.changes ?? 0 };
    },
    async batch(statements) {
      if (statements.length === 0) return [];
      const res = await d1.batch(statements.map((s) => stmt(s.sql, s.params)));
      return res.map((r) => ({ changes: r.meta.changes ?? 0 }));
    },
  };
}

/* ---------------------------- node:sqlite ---------------------------- */

interface NodeStatementLike {
  all(...params: SqlValue[]): unknown[];
  get(...params: SqlValue[]): unknown;
  run(...params: SqlValue[]): { changes: number | bigint };
}
export interface NodeSqliteLike {
  prepare(sql: string): NodeStatementLike;
  exec(sql: string): void;
}

export function nodeSqliteAdapter(db: NodeSqliteLike): SqlDb {
  // node:sqlite devuelve objetos con prototipo nulo; se copian a objetos normales.
  const plain = <T>(row: unknown) => (row ? ({ ...(row as object) } as T) : null);
  return {
    async all<T>(sql: string, ...params: SqlParam[]) {
      return db.prepare(sql).all(...normalizeParams(params)).map((r) => plain<T>(r)!);
    },
    async first<T>(sql: string, ...params: SqlParam[]) {
      return plain<T>(db.prepare(sql).get(...normalizeParams(params)));
    },
    async run(sql: string, ...params: SqlParam[]) {
      return { changes: Number(db.prepare(sql).run(...normalizeParams(params)).changes) };
    },
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const out = statements.map((s) => ({ changes: Number(db.prepare(s.sql).run(...normalizeParams(s.params)).changes) }));
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

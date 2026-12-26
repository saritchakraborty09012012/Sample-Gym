import postgres from 'postgres';

type Sql = ReturnType<typeof postgres>;

declare global {
  // eslint-disable-next-line no-var
  var __t3_sql__: Sql | undefined;
}

export function hasDatabase() {
  return Boolean(process.env.DATABASE_URL);
}

export function getSql(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not configured');
  if (!globalThis.__t3_sql__) {
    globalThis.__t3_sql__ = postgres(url, {
      max: 4,
      prepare: false,
      ssl: 'require',
      connect_timeout: 12,
      idle_timeout: 20,
      transform: { undefined: null },
    });
  }
  return globalThis.__t3_sql__;
}

/** Safe read helper — returns fallback when the database is unreachable so public pages never crash. */
export async function safeQuery<T>(fn: (sql: Sql) => Promise<T>, fallback: T): Promise<T> {
  if (!hasDatabase()) return fallback;
  try {
    return await fn(getSql());
  } catch (err) {
    console.error('[db] query failed:', err instanceof Error ? err.message : err);
    return fallback;
  }
}

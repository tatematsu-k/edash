import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

/**
 * Postgres接続。DATABASE_URL でローカルDocker / 本番Neon を切り替える。
 * postgres-js はローカルPostgresとNeonの両方で動作する。
 */
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is not set');
}

// Next.jsのホットリロードで接続が増殖しないようグローバルにキャッシュ
const globalForDb = globalThis as unknown as {
  __edashSql?: ReturnType<typeof postgres>;
};

const sql = globalForDb.__edashSql ?? postgres(connectionString, { max: 10 });
if (process.env.NODE_ENV !== 'production') {
  globalForDb.__edashSql = sql;
}

export const db = drizzle(sql, { schema });
export { sql };

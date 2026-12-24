import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { Query } from './app.ts';

/** A real Postgres in this process, for development and tests. */
export async function localDatabase(folder?: string): Promise<Query> {
  const pg = new PGlite(folder);
  await pg.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  return async (sql, values = []) => (await pg.query(sql, values)).rows as never;
}

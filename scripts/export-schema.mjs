/** Writes supabase/schema.sql from the SQL kept in src/db/cloudSync.ts, so there is one source. */
import { readFileSync, writeFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/db/cloudSync.ts', import.meta.url), 'utf8');
const sql = source.match(/SCHEMA_SQL = `([\s\S]*?)`;/)?.[1];
if (!sql) throw new Error('SCHEMA_SQL not found');
writeFileSync(new URL('../supabase/schema.sql', import.meta.url), `-- Luffy Chess: optional cross-device sync. Run once in the Supabase SQL editor.\n${sql}`);

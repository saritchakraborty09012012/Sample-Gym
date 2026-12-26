import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { loadEnv } from './lib/env.mjs';

loadEnv();
const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL (or DIRECT_DATABASE_URL) is not set. Copy .env.example to .env.local and fill Supabase pooler credentials.');
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false, ssl: 'require', connect_timeout: 20, idle_timeout: 5 });
const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations');

try {
  await sql`create table if not exists public.schema_migrations (
    version text primary key,
    applied_at timestamptz not null default now()
  )`;
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const existing = await sql`select 1 from public.schema_migrations where version = ${file}`;
    if (existing.length) {
      console.log(`skip   ${file} (already applied)`);
      continue;
    }
    const text = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into public.schema_migrations (version) values (${file})`;
    });
    console.log(`applied ${file}`);
  }
  const tables = await sql`select table_name from information_schema.tables where table_schema='public' order by 1`;
  console.log(`schema public tables (${tables.length}): ${tables.map((r) => r.table_name).join(', ')}`);
} catch (err) {
  console.error('Migration failed:', err.message);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}

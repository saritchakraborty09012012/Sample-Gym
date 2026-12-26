import { getSql } from '@/lib/db';
import { configStatus, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  let db = false;
  try {
    const sql = getSql();
    await sql`select 1 as ok`;
    db = true;
  } catch {
    db = false;
  }
  return json({ ok: true, db, time: new Date().toISOString(), ...configStatus() });
}

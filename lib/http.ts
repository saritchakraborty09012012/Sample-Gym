import { getPaymentsMode } from './payments';
import { metaConfigured } from './meta';

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function configStatus() {
  return {
    paymentsMode: getPaymentsMode(),
    meta: metaConfigured(),
    supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    database: Boolean(process.env.DATABASE_URL),
  };
}

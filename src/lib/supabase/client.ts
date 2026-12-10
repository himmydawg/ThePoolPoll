import { createBrowserClient } from '@supabase/ssr';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** True when the app is connected to a Supabase project. Otherwise it runs in demo mode. */
export const LIVE = !!(SUPABASE_URL && SUPABASE_KEY);

export function createClient() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
}

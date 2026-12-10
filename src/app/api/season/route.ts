import { cacheLife } from 'next/cache';
import { connection } from 'next/server';
import { makeRealProvider } from '@/lib/providers/real';

/**
 * The real season (schedules, results, team colours and logos) for demo mode, so the app shows real games
 * without a database. Cached for an hour.
 */
async function getSeason() {
  'use cache';
  cacheLife('hours');
  return makeRealProvider().load(new Date());
}

export async function GET() {
  await connection();
  try {
    return Response.json(await getSeason());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

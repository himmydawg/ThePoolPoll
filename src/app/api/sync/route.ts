import { createClient } from '@supabase/supabase-js';
import { getProvider } from '@/lib/providers';

/**
 * Pulls the schedule, teams, logos and results from the configured provider into Supabase.
 * Call it on a schedule (Vercel Cron sends GET with `Authorization: Bearer $CRON_SECRET`) or by hand with curl.
 */
async function sync(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return Response.json({ error: 'Supabase env vars are missing.' }, { status: 500 });

  const db = createClient(url, key, { auth: { persistSession: false } });
  const provider = getProvider();
  try {
    const { leagues, teams, games } = await provider.load(new Date());
    const up = async (table: string, rows: object[]) => {
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await db.from(table).upsert(rows.slice(i, i + 500));
        if (error) throw new Error(`${table}: ${error.message}`);
      }
    };
    await up('leagues', leagues);
    await up('teams', teams);
    await up('games', games);
    return Response.json({ provider: provider.name, leagues: leagues.length, teams: teams.length, games: games.length });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

export const GET = sync;
export const POST = sync;

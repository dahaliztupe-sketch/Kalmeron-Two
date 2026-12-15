import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/src/lib/firebase-admin';
import { runWeeklyPlanning } from '@/src/ai/orchestrator/weekly-planning';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function handlePOST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'cron_disabled_no_secret' }, { status: 503 });
  }
  if (!cronAuthorized(req, secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const single = url.searchParams.get('userId');
  let userIds: string[] = [];
  if (single) userIds = [single];
  else {
    try { const snap = await adminDb.collection('twins').limit(500).get(); userIds = snap.docs.map((d) => d.id); }
    catch { userIds = []; }
  }
  const results: unknown[] = [];
  for (const uid of userIds) {
    try { const r = await runWeeklyPlanning(uid) as { planId?: string } | null; results.push({ userId: uid, planId: r?.planId ?? null }); }
    catch (e: unknown) { results.push({ userId: uid, error: e instanceof Error ? e.message : String(e) }); }
  }
  return NextResponse.json({ usersProcessed: results.length, results });
}
async function handleGET(req: NextRequest) { return POST(req); }

export const GET = timedRoute('/api/cron/weekly-planning', handleGET);

export const POST = timedRoute('/api/cron/weekly-planning', handlePOST);

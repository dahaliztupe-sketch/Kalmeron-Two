/**
 * Weekly OKR cron — يولّد أهدافاً أسبوعية لكل مستخدم نشط.
 * يستدعى من Replit Scheduled Deployment أو Vercel Cron كل أحد منتصف الليل.
 * Header: x-cron-secret: <CRON_SECRET>
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/src/lib/firebase-admin';
import { generateWeeklyGoals } from '@/src/ai/agents/okr/agent';
import { toErrorMessage } from '@/src/lib/errors/to-message';
import { timedRoute } from '@/src/lib/observability/route-timing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function authorized(req: NextRequest, secret: string): boolean {
  if (req.headers.get('Authorization') === `Bearer ${secret}`) return true;
  if (req.headers.get('x-cron-secret') === secret) return true;
  return false;
}

async function handlePOST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'cron_disabled_no_secret' }, { status: 503 });
  }
  if (!authorized(req, secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // Active users = those with a digital twin doc; fallback to optional ?userId override.
  const url = new URL(req.url);
  const single = url.searchParams.get('userId');
  let userIds: string[] = [];
  if (single) {
    userIds = [single];
  } else {
    try {
      const snap = await adminDb.collection('twins').limit(500).get();
      userIds = snap.docs.map((d) => d.id);
    } catch { userIds = []; }
  }

  const results: unknown[] = [];
  for (const uid of userIds) {
    try {
      const r = await generateWeeklyGoals(uid);
      results.push({ userId: uid, count: r.count });
    } catch (e: unknown) {
      results.push({ userId: uid, error: toErrorMessage(e, 'failed') });
    }
  }
  return NextResponse.json({ usersProcessed: results.length, results });
}

async function handleGET(req: NextRequest) { return POST(req); }

export const GET = timedRoute('/api/cron/weekly-okr', handleGET);

export const POST = timedRoute('/api/cron/weekly-okr', handlePOST);

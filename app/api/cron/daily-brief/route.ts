/**
 * Cron: Daily Brief delivery
 * Runs hourly; sends to each opted-in user whose chosen hour has arrived in
 * their own timezone. Per-user idempotency is a deterministic document id, so
 * a second run in the same local day does nothing.
 *
 * Trigger via: GET /api/cron/daily-brief
 * Protect with: Authorization: Bearer <CRON_SECRET> (Vercel Cron) or the
 * x-cron-secret header. Fails closed when CRON_SECRET is unset.
 *
 * Scheduled in vercel.json as "0 * * * *" (hourly). Each run only sends to
 * users whose local hour has arrived, and the deterministic document id makes
 * a repeat run in the same local day a no-op.
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldPath } from 'firebase-admin/firestore';
import { adminDb } from '@/src/lib/firebase-admin';
import { generateDailyBrief, formatBriefForChannel } from '@/src/lib/daily-brief/generator';
import { shouldSendNow, localDateKey } from '@/src/lib/daily-brief/schedule';
import { channelReadiness, sendMessage } from '@/src/lib/integrations/omnichannel';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const cronLogger = logger.child({ cron: 'daily-brief' });

/** Bounded so one invocation cannot run past the platform timeout. */
const USERS_PER_RUN = 200;

function verifyCronSecret(req: NextRequest): 'ok' | 'disabled' | 'unauthorized' {
  const secret = process.env.CRON_SECRET;
  // Fail closed: a missing secret must never mean "open to the internet". The
  // caller gets 503 (the route is switched off) rather than 401 (you sent the
  // wrong secret), so an unset secret is not mistaken for a bad credential.
  if (!secret) return 'disabled';
  if (req.headers.get('authorization') === `Bearer ${secret}`) return 'ok';
  if (req.headers.get('x-cron-secret') === secret) return 'ok';
  return 'unauthorized';
}

interface BriefPrefs {
  whatsapp?: boolean;
  email?: boolean;
  phoneE164?: string;
  emailAddress?: string;
  sendAtHour?: number;
  timezone?: string;
}

async function handleGET(req: NextRequest) {
  const auth = verifyCronSecret(req);
  if (auth === 'disabled') {
    return NextResponse.json({ error: 'cron_disabled', hint: 'CRON_SECRET is not set' }, { status: 503 });
  }
  if (auth === 'unauthorized') {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const now = new Date();
  const readiness = channelReadiness();
  const cursor = req.nextUrl.searchParams.get('cursor') ?? undefined;

  let query = adminDb
    .collection('users')
    .orderBy(FieldPath.documentId())
    .limit(USERS_PER_RUN);
  if (cursor) query = query.startAfter(cursor);

  const users = await query.get().catch((e: unknown) => {
    cronLogger.error({ error: String(e) }, 'user_scan_failed');
    return null;
  });
  if (!users) {
    return NextResponse.json({ error: 'scan_failed' }, { status: 500 });
  }

  let considered = 0;
  let due = 0;
  let sent = 0;
  let alreadySent = 0;
  let noDestination = 0;
  let failed = 0;

  for (const userDoc of users.docs) {
    considered++;
    const prefsSnap = await userDoc.ref
      .collection('preferences')
      .doc('daily_brief')
      .get()
      .catch(() => null);
    if (!prefsSnap?.exists) continue;
    const prefs = (prefsSnap.data() ?? {}) as BriefPrefs;

    if (!shouldSendNow(prefs, now)) continue;
    due++;

    const targets: Array<{ channel: 'whatsapp' | 'email'; recipient: string }> = [];
    if (prefs.whatsapp && prefs.phoneE164 && readiness.whatsapp) {
      targets.push({ channel: 'whatsapp', recipient: prefs.phoneE164 });
    }
    if (prefs.email && prefs.emailAddress && readiness.email) {
      targets.push({ channel: 'email', recipient: prefs.emailAddress });
    }
    if (targets.length === 0) {
      // Either nothing was chosen, or the chosen channel has no credentials on
      // this deployment. Both are "not this run's problem" rather than errors.
      noDestination++;
      continue;
    }

    const dateKey = localDateKey(prefs.timezone, now);
    const deliveryRef = adminDb.collection('daily_brief_deliveries').doc(`${userDoc.id}_${dateKey}`);
    const existing = await deliveryRef.get().catch(() => null);
    if (existing?.exists) {
      alreadySent++;
      continue;
    }

    try {
      const brief = await generateDailyBrief(userDoc.id);
      const results: Record<string, unknown> = {};
      for (const t of targets) {
        const text = formatBriefForChannel(brief, t.channel);
        results[t.channel] = await sendMessage(
          t.channel,
          { subject: 'إيجاز كلميرون اليومي', text },
          t.recipient,
        ).catch((e: unknown) => ({ ok: false, error: String(e) }));
      }
      const anyOk = Object.values(results).some((r) => (r as { ok?: boolean })?.ok);
      await deliveryRef.set({
        userId: userDoc.id,
        dateKey,
        channels: targets.map((t) => t.channel),
        results,
        sentAt: new Date(),
        source: 'cron',
      });
      if (anyOk) sent++;
      else failed++;
    } catch (e: unknown) {
      failed++;
      cronLogger.error({ userId: userDoc.id, error: String(e) }, 'brief_failed');
    }
  }

  const lastDoc = users.docs[users.docs.length - 1];
  const nextCursor = users.docs.length === USERS_PER_RUN && lastDoc ? lastDoc.id : null;

  cronLogger.info({ considered, due, sent, alreadySent, noDestination, failed }, 'run_complete');

  return NextResponse.json({
    ok: true,
    considered,
    due,
    sent,
    alreadySent,
    noDestination,
    failed,
    readiness,
    nextCursor,
  });
}

export const GET = timedRoute('/api/cron/daily-brief', handleGET);

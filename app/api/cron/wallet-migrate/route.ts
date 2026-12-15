/**
 * POST /api/cron/wallet-migrate
 *
 * يُشغّل ترحيل المحافظ القديمة عند الطلب، بالشكل الذي وافق عليه صاحب المنتج
 * (2026-12-08): الحدّ المخزَّن الذي ليس حدّ خطة حالية يُعاد تحجيمه نسبياً،
 * فيبقى الرصيد نسبةً لا عدداً مطلقاً (2,865 من 3,000 تصبح 96 من 100).
 *
 * لماذا مسار مستقل: مهمة الليلة تعمل بـ`dryRun` افتراضياً حتى يُقرَّر الترحيل،
 * ولم يكن هناك سطح يسمح بالقرار في وقته. هذا المسار هو ذلك السطح، ولا يفعل
 * شيئاً بذاته: الافتراضي فيه أيضاً `dryRun=1`، والكتابة تحتاج `dryRun=0`
 * صريحاً.
 *
 * القيود:
 *  - مفتاح cron فقط، ولا نسخة تُنادى من متصفّح.
 *  - مجاميع فقط في الرد وفي سطر السجل: لا معرّف مستخدم ولا بريد. العيّنة التي
 *    يحملها الملخّص أرقام خطط وأرصدة، بلا صاحب.
 *  - لا يُضاف إلى `vercel.json`، فعدد مهام cron لا يتغيّر.
 */
import { NextRequest, NextResponse } from 'next/server';
import { reconcileStaleWallets } from '@/src/lib/billing/reconcile-wallets';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';
export const maxDuration = 60;

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

async function handlePOST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'cron_wallet_migrate_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (!cronAuthorized(req, cronSecret)) {
    logger.warn({ msg: 'cron_wallet_migrate_unauthorized' });
    return unauthorized();
  }

  const params = req.nextUrl.searchParams;
  if (params.get('migrate') !== '1') {
    return NextResponse.json(
      { error: 'migrate=1 is required; this route only runs the legacy migration' },
      { status: 400 },
    );
  }
  // الافتراضي قراءة: الكتابة تحتاج `dryRun=0` صريحاً.
  const dryRun = params.get('dryRun') !== '0';

  const summary = await reconcileStaleWallets({ dryRun, migrate: true });
  // سطر السجل أرقام فقط: لا معرّف ولا بريد.
  logger.info({
    msg: 'cron_wallet_migrate',
    dryRun,
    scanned: summary.scanned,
    changed: summary.changed,
    clamped: summary.clamped,
    migrated: summary.migrated,
    written: summary.written,
    wouldWrite: summary.wouldWrite,
    legacyWallets: summary.legacy.wallets,
    legacyCredits: summary.legacy.credits,
  });
  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } });
}

/** أي طريقة غير POST لا تفعل شيئاً: هذا مسار كتابة. */
async function handleGET() {
  return NextResponse.json({ error: 'POST only' }, { status: 405 });
}

export const GET = timedRoute('/api/cron/wallet-migrate', handleGET);

export const POST = timedRoute('/api/cron/wallet-migrate', handlePOST);

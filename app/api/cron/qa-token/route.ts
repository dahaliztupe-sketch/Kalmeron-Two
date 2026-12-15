/**
 * POST /api/cron/qa-token
 *
 * ⚠️ أدوات إثبات مؤقتة، لا ميزة. تُحذف عند وصول تسجيل الدخول بالبريد كمرحلة
 * مخطَّطة (email sign-in)، وهي الشرط المكتوب لبقائها.
 *
 * لماذا: التطبيق يسجّل الدخول بجوجل فقط، فلا توجد هوية اختبار نستطيع تشغيلها
 * بأنفسنا، وكل سطر في الحلقة كان ينتهي بـ«لم يُثبَت على الإنتاج» لأنه يحتاج
 * جلسة مسجّلة. هذا المسار يصنع توكناً مخصّصاً (custom token) لهوية اختبار واحدة
 * ثابتة في الإعداد، فتُثبت المسارات المسجّلة بلا حساب حقيقي ولا بريد.
 *
 * القيود، وهي شروط صاحب المنتج لا اختياراتنا:
 *  - مفتاح cron فقط. لا مسار آخر للمصادقة.
 *  - الهوية من `QA_TEST_UID` وحده. الطلب لا يستطيع تسمية uid: لا معامل ولا جسم.
 *  - يُرفض إن كان `QA_TEST_UID` ضمن `PLATFORM_ADMIN_UIDS`، فخطأ إعداد واحد لا
 *    يحوّله إلى مصنع توكّنات لحساب المالك.
 *  - سطر سجل لكل استخدام: الغرض والمعرّف ومعرّف الإصدار، ولا يُسجَّل التوكّن.
 *  - `confirm=<mintId>` يسجّل أن التوكّن استُخدم فعلاً، فيُفرَّق بين إصدار لم
 *    يُستخدم وإثبات جرى.
 *
 * كيف يُستخدم التوكّن (مكتوب لأنه كلّف محاولة فاشلة في 2026-12-08): التوكّن
 * المخصّص يُبادَل بـ idToken عند
 * `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=<NEXT_PUBLIC_FIREBASE_API_KEY>`
 * ومفتاح الويب في هذا المشروع **مقيَّد بالـreferrer**، فالنداء من سكربت بلا
 * `Referer` و`Origin` لتطبيق الويب نفسه يعود
 * 403 «Permission denied on the service». أضف الترويستين فيعمل.
 */
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { adminAuth } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';
export const maxDuration = 30;

function adminUids(): string[] {
  return (process.env.PLATFORM_ADMIN_UIDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

async function handlePOST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'qa_token_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (!cronAuthorized(req, cronSecret)) {
    logger.warn({ msg: 'qa_token_unauthorized' });
    return unauthorized();
  }

  const uid = (process.env.QA_TEST_UID || '').trim();
  if (!uid) {
    logger.warn({ msg: 'qa_token_not_configured' });
    return NextResponse.json({ error: 'QA_TEST_UID not configured' }, { status: 503 });
  }
  if (adminUids().includes(uid)) {
    // لا يصنع توكناً لحساب مشرف منصة: هذا الحساب صاحب المنتج.
    logger.error({ msg: 'qa_token_refused_admin_uid', uid });
    return NextResponse.json(
      { error: 'QA_TEST_UID is a platform admin uid; refusing to mint' },
      { status: 409 },
    );
  }

  const params = req.nextUrl.searchParams;
  const confirm = params.get('confirm');
  if (confirm) {
    logger.info({ msg: 'qa_token_used', mintId: confirm, uid });
    return NextResponse.json({ confirmed: true, mintId: confirm, uid });
  }

  const purpose = (params.get('purpose') || 'unspecified').slice(0, 120);
  const mintId = randomUUID();
  // العلامة في الرمز نفسه: أي دور يُفتح بهذا الرمز يُعرف أنه دور فحص، فيستثنيه
  // فحص الاتساق ويقول ذلك في نتيجته.
  const token = await adminAuth.createCustomToken(uid, { probe: true });
  logger.info({ msg: 'qa_token_minted', mintId, uid, purpose, used: false });
  return NextResponse.json(
    { token, mintId, uid, purpose },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/** مسار إصدار: لا GET. */
async function handleGET() {
  return NextResponse.json({ error: 'POST only' }, { status: 405 });
}

export const GET = timedRoute('/api/cron/qa-token', handleGET);

export const POST = timedRoute('/api/cron/qa-token', handlePOST);

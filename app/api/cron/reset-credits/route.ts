/**
 * GET /api/cron/reset-credits
 *
 * Called by an external cron scheduler (e.g. Vercel Cron, GitHub Actions,
 * or any HTTP-based scheduler) to trigger daily and monthly credit resets.
 *
 * Security: protected by `Authorization: Bearer <CRON_SECRET>`.
 * Set CRON_SECRET in environment variables and configure your scheduler
 * to send: `Authorization: Bearer <value>`.
 */
import { NextRequest, NextResponse } from 'next/server';
import { resetMonthlyCredits } from '@/src/lib/billing/reset-scheduler';
import { purgeTurnCosts } from '@/src/lib/llm/turn-cost-retention';
import { purgeTurnRecords } from '@/src/lib/llm/turn-record-retention';
import { reconcileStaleWallets } from '@/src/lib/billing/reconcile-wallets';
import { sweepStaleChatTurns, reconcileClosedTurns, sweepOrphanLedgerTurns } from '@/src/lib/chat/turn-sweeper';
import { buildAdminReviewDigest } from '@/src/lib/billing/admin-review-digest';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';

export const runtime = 'nodejs';

async function handleGET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ event: 'cron_reset_credits_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || authHeader !== `Bearer ${cronSecret}`) {
    logger.warn({ event: 'cron_reset_credits_unauthorized', ip: req.headers.get('x-forwarded-for') });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // تقرير بلا كتابة: يُطلب صراحةً، ولا يُشغّل أي تصفير ولا أي قصّ.
  // الرقم المطلوب لمن يقرّر ترحيل المحافظ القديمة، بلا أثر على أحد.
  if (req.nextUrl?.searchParams?.get('dryRun') === 'legacy') {
    const report = await reconcileStaleWallets({ dryRun: true });
    logger.info({ event: 'wallet_legacy_report', ...report });
    return NextResponse.json({ ...report, ok: true, wrote: 0 });
  }

  const startedAt = Date.now();
  const results: Record<string, unknown> = {};

  // ملخص المراجعة البشرية: يُبنى مع هذه المهمة اليومية نفسها ولا يفشلها.
  // الاسترداد والاعتراض لا يغيّران خطة أحد تلقائياً، فالملخص هو ما يجعل
  // البنود مرئية بدل أن تبقى في مجموعة لا يقرؤها أحد.
  try {
    const digest = await buildAdminReviewDigest();
    results.adminReview = {
      ok: true,
      openCount: digest.openCount,
      byKind: digest.byKind,
      oldestCreatedAt: digest.oldestCreatedAt,
    };
  } catch (e) {
    results.adminReview = { ok: false, error: e instanceof Error ? e.message : 'unknown' };
  }

  try {
    const monthlyResult = await resetMonthlyCredits();
    results.monthly = { ok: true, usersReset: monthlyResult.usersReset };
    logger.info({ event: 'cron_monthly_credits_reset', usersReset: monthlyResult.usersReset });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_monthly_credits_reset_failed', error: msg });
    results.monthly = { ok: false, error: msg, usersReset: 0 };
  }

  // تقادم سجل التكلفة يعمل مع هذه المهمة اليومية نفسها، لا في مهمة ثامنة:
  // خطة Vercel تحدّ عدد مهام cron، ومهمة لا تُشغَّل لا تصفّي شيئاً. فشل
  // التصفير لا يُفشل تصفير الأرصدة، ويُبلَّغ عنه في نفس الرد.
  try {
    const purge = await purgeTurnCosts();
    results.purge = {
      ok: !purge.cause,
      deleted: purge.deleted,
      refused: purge.refused,
      truncated: purge.truncated,
      days: purge.days,
      ...(purge.cause ? { error: purge.cause } : {}),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_purge_turn_costs_failed', error: msg });
    results.purge = { ok: false, error: msg };
  }

  // سجل الدور نفسه (وثيقة لكل رسالة، أُضيف 2026-12-08): تصفير turn_costs لا
  // يمسّه، فبلا هذا السطر تنمو المجموعة إلى الأبد. النافذة 30 يوماً، والدور
  // المفتوح لا يُحذف أبداً لأن إيقافاً حقيقياً قد يقرأه بعد قليل.
  try {
    const records = await purgeTurnRecords();
    results.turnRecords = {
      ok: !records.cause,
      deleted: records.deleted,
      refused: records.refused,
      truncated: records.truncated,
      days: records.days,
      ...(records.cause ? { error: records.cause } : {}),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_purge_turn_records_failed', error: msg });
    results.turnRecords = { ok: false, error: msg };
  }

  // مطالبات رسائل واتساب الواردة: صفّ لكل رسالة، عمره يومان. بلا هذا السطر
  // تنمو المجموعة مع كل رسالة إلى الأبد، وهي ليست بيانات مستخدم تحتفظ بها
  // عمداً - تُحذف بمجرد أن يستحيل أن يصل تكرار لها.
  try {
    // Dynamic on purpose: this module pulls the admin SDK, and the daily job must
    // not fail to load because of a dependency it only needs once a day.
    const { purgeInboundClaims } = await import('@/src/lib/whatsapp/inbound-claims');
    const claims = await purgeInboundClaims();
    results.inboundClaims = { ok: true, ...claims };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_purge_inbound_claims_failed', error: msg });
    results.inboundClaims = { ok: false, error: msg };
  }

  // تسوية المحافظ القديمة على السلم: تقصّ ولا تمنح، وتكرارها لا يغيّر شيئاً.
  // محفظة أُنشئت قبل السلم تحمل 3,000؛ لا أحد دفع مقابلها فلا تُمنح.
  // لا كتابة على أرصدة الناس قبل قرار صاحبه (2026-12-07). القصّ كان يمحو
  // 2,772 رصيداً من محفظة على سلم قديم في نفس الليلة. يبقى التجفيف قائماً
  // حتى يأتي القرار ومعه الترحيل، في نفس التغيير.
  try {
    const reconcile = await reconcileStaleWallets({ dryRun: true });
    results.reconcile = { ok: true, ...reconcile };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_reconcile_wallets_failed', error: msg });
    results.reconcile = { ok: false, error: msg };
  }

  // إغلاق أدوار الدردشة المهجورة: ما دون 200 محرف يُرد، وما فوقه يبقى.
  // القطع من العميل لا يُشاهَد داخل الطلب، فتبقى الوثيقة `open` وتكلفتها خارج
  // مجموع اليوم (أُثبت على الإنتاج 2026-12-08). لا يزيد خصماً ولا ينشئ واحداً.
  try {
    const sweep = await sweepStaleChatTurns();
    results.chatTurns = { ok: true, ...sweep };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_sweep_chat_turns_failed', error: msg });
    results.chatTurns = { ok: false, error: msg };
  }

  // تسوية سجل التكلفة لما أُغلق من طلب آخر (زر الإيقاف): يُغلق `chat_turns`
  // ويبقى `turn_costs` مفتوحاً، فيُعدّ الدور مهجوراً في تدقيق اليوم.
  try {
    const reconcile = await reconcileClosedTurns();
    results.chatTurnReconcile = { ok: true, ...reconcile };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_reconcile_closed_turns_failed', error: msg });
    results.chatTurnReconcile = { ok: false, error: msg };
  }

  // صفّ تكلفة بلا وثيقة دور: لا يعرف عنه زر الإيقاف ولا المغسلة شيئاً. يُغلق
  // `kept` بعد المهلة، بلا حركة مال، وبسطر سجل يقول إن الوثيقة كانت وحيدة.
  try {
    const orphans = await sweepOrphanLedgerTurns();
    results.chatTurnOrphans = { ok: true, ...orphans };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    logger.error({ event: 'cron_sweep_orphan_turns_failed', error: msg });
    results.chatTurnOrphans = { ok: false, error: msg };
  }

  const durationMs = Date.now() - startedAt;
  logger.info({ event: 'cron_reset_credits_done', durationMs, results });

  return NextResponse.json({ ok: true, durationMs, results });
}

export const GET = timedRoute('/api/cron/reset-credits', handleGET);

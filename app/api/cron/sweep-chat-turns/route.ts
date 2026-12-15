/**
 * POST /api/cron/sweep-chat-turns
 *
 * يغلق أدوار الدردشة التي بقيت `open` بعد المهلة، بقاعدة زر الإيقاف نفسها:
 * ما دون 200 محرف يُرد، وما فوقه يبقى. لا يزيد خصماً ولا ينشئ واحداً.
 *
 * لماذا مسار مستقل بلا جدولة: عدد مهام cron في `vercel.json` ثابت بقرار صاحب
 * المنتج، فلا نضيف مهمة. المهمة الليلية (`/api/cron/reset-credits`) تنادي
 * الدالة نفسها، وهذا المسار للنداء اليدوي وللإثبات.
 */
import { NextRequest, NextResponse } from 'next/server';
import { sweepStaleChatTurns, reconcileClosedTurns, sweepOrphanLedgerTurns } from '@/src/lib/chat/turn-sweeper';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function handlePOST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'chat_turn_sweep_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (!cronAuthorized(req, cronSecret)) {
    logger.warn({ msg: 'chat_turn_sweep_unauthorized' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await sweepStaleChatTurns();
    logger.info({ msg: 'chat_turn_sweep', ...result });
    let reconciled: unknown = null;
    try {
      reconciled = await reconcileClosedTurns();
      logger.info({ msg: 'chat_turn_reconcile', ...(reconciled as object) });
    } catch (e) {
      reconciled = { error: e instanceof Error ? e.message : 'unknown' };
      logger.warn({ msg: 'chat_turn_reconcile_failed', ...(reconciled as object) });
    }
    let orphans: unknown = null;
    try {
      orphans = await sweepOrphanLedgerTurns();
      logger.info({ msg: 'chat_turn_orphans', ...(orphans as object) });
    } catch (e) {
      orphans = { error: e instanceof Error ? e.message : 'unknown' };
      logger.warn({ msg: 'chat_turn_orphans_failed', ...(orphans as object) });
    }
    return NextResponse.json(
      { ...result, reconciled, orphans },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown';
    logger.error({ msg: 'chat_turn_sweep_failed', error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handleGET() {
  return NextResponse.json({ error: 'POST only' }, { status: 405 });
}

export const GET = timedRoute('/api/cron/sweep-chat-turns', handleGET);

export const POST = timedRoute('/api/cron/sweep-chat-turns', handlePOST);

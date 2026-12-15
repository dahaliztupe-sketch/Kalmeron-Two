/**
 * GET /api/cron/purge-turn-costs
 *
 * يحذف صفوف `turn_costs` الأقدم من نافذة الاحتفاظ (365 يوماً افتراضياً) ويكتب
 * سجل تشغيل دائم في `retention_runs`. محمي بـ`Authorization: Bearer CRON_SECRET`
 * مثل بقية مسارات cron.
 *
 * ملاحظة: لا يُضاف إلى vercel.json هنا. خطة Vercel تحدّ عدد مهام cron، وهذا
 * المشروع فيه سبع بالفعل، فلا أضيف ثامنة لا أعرف إن كانت ستُشغَّل. المسار جاهز
 * للنداء من نفس مُشغّل بقية المهام.
 */
import { NextRequest, NextResponse } from 'next/server';
import { purgeTurnCosts } from '@/src/lib/llm/turn-cost-retention';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';

async function handleGET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'cron_purge_turn_costs_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (!cronAuthorized(req, cronSecret)) {
    logger.warn({ msg: 'cron_purge_turn_costs_unauthorized' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const result = await purgeTurnCosts();
  return NextResponse.json({ ok: !result.cause, result });
}

export const GET = timedRoute('/api/cron/purge-turn-costs', handleGET);

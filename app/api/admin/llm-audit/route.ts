import { NextRequest, NextResponse } from 'next/server';
import { getRecentAudit, getCostSnapshot, getCostByModel } from '@/src/lib/llm/gateway';
import { readTurnCostRollup } from '@/src/lib/llm/turn-cost-rollup';
import { requirePlatformAdmin } from '@/src/lib/security/require-admin';
import { queryInt } from '@/src/lib/http/query-number';

export const runtime = 'nodejs';

/**
 * 🔒 Platform admin only (`PLATFORM_ADMIN_UIDS`)، كبقية مسارات لوحة الإدارة.
 *
 * كان هذا المسار الوحيد بينها الذي يحرسه `ADMIN_EMAILS`، وهي قائمة بريد تفشل
 * مغلقة حين لا تُضبط في البيئة. النتيجة: من هو مشرف منصة فعلاً يرى كل لوحات
 * `/admin` تعمل له إلا لوحة تكلفة اليوم، لأن المسار الذي يقرأ سجل `turn_costs`
 * يسأل قائمة ثانية. قائمتا سماح لواجهة واحدة انحراف مضمون: واحدة تُضبط
 * والأخرى تُنسى، فيصير الرقم المالي غائباً بلا خطأ ظاهر. حارس واحد الآن.
 */
export async function GET(req: NextRequest) {
  const admin = await requirePlatformAdmin(req);
  if (admin instanceof Response) return admin;
  const limit = queryInt(req.nextUrl.searchParams.get('limit'), { min: 1, max: 500, fallback: 100 });
  const summary = req.nextUrl.searchParams.get('summary');
  // المجاميع من السجل الحقيقي (`turn_costs`)، لا من ذاكرة النسخة. الذاكرة
  // تبدأ فارغة عند كل بداية باردة وتختلف بين النسخ، فلا تصلح لرقم "تكلفة اليوم".
  const rollup = await readTurnCostRollup();
  if (summary === 'byModel') {
    return NextResponse.json({
      byModel: rollup.byModel,
      source: rollup.source,
      turns: rollup.turns,
      totalUsd: rollup.costUsd,
      truncated: rollup.truncated,
      tokensPerModel: rollup.tokensPerModel,
      since: new Date(rollup.sinceMs).toISOString(),
      until: new Date(rollup.untilMs).toISOString(),
      ...(rollup.cause ? { cause: rollup.cause } : {}),
      // للتشخيص فقط، وموسوم بأنه ذاكرة هذه النسخة لا مجموع اليوم.
      instance: getCostByModel(),
    });
  }
  return NextResponse.json({
    audit: getRecentAudit(limit),
    cost: getCostSnapshot(),
    byModel: rollup.byModel,
    costLedger: rollup,
  });
}

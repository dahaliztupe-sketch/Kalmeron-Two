/**
 * عدّاد استهلاك لمسار واحد غير محادثة، يُكتب في `usage_daily` بأرقام المزوّد.
 *
 * سبب وجود الملف: `usage_daily` كانت تُكتب من مسار المحادثة وحده
 * (`app/api/chat/route.ts`). مجلس الإدارة ومسارات `withMeteredAIGuard`
 * (نحو خمسة وعشرين مساراً) تنادي النموذج ولا تكتب شيئاً، فمجموع اليوم أقل من
 * الحقيقة بمقدار كل ما استهلكته، والمستخدم المسجّل يظهر ناقصاً كما يظهر الزائر.
 *
 * العدّاد يجمع ما تعيده البوابة في `meta` (رموز المزوّد وتكلفته، أو غيابهما
 * صريحاً) ثم يكتبه في دلو واحد: معرّف المستخدم، أو `guest-system` للزائر.
 * الزائر لا يملك محفظة، فلا يُكتب في `user_credits` شيء أبداً من هنا.
 */
import { recordProviderUsage } from '@/src/lib/billing/credit-manager';

/** دلو الزائر: نفس الدلو الذي يكتب فيه مسار المحادثة دور الزائر. */
export const GUEST_USAGE_BUCKET = 'guest-system';

/** الحقول التي تعيدها البوابة عن نداء واحد. كلها اختيارية: الغياب يعني «لم يبلّغ المزوّد». */
export interface CallUsageMeta {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  costSource?: 'provider' | 'unpriced' | 'unavailable';
}

export interface UsageAccumulator {
  /** عدد نداءات النموذج التي وقعت فعلاً في هذا الطلب. */
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** النداءات التي بلّغ المزوّد عن تكلفتها. */
  pricedCalls: number;
}

export function emptyUsage(): UsageAccumulator {
  return { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, pricedCalls: 0 };
}

/**
 * يضيف نداءً واحداً. النداء الذي لا يبلّغ المزوّد عن رموزه يُعدّ ويُترك بلا
 * رموز: لا تقدير من طول النص، كما في `cost-line.ts`.
 */
export function addCallUsage(acc: UsageAccumulator, meta: CallUsageMeta | null | undefined): void {
  // النداء وقع ولو غابت أرقامه: يُعدّ، ويُترك بلا رموز بدل أن يُسقط أو يُقدَّر.
  acc.calls += 1;
  if (!meta) return;
  if (typeof meta.inputTokens === 'number' && Number.isFinite(meta.inputTokens)) {
    acc.inputTokens += meta.inputTokens;
  }
  if (typeof meta.outputTokens === 'number' && Number.isFinite(meta.outputTokens)) {
    acc.outputTokens += meta.outputTokens;
  }
  // تكلفة سالبة أو غير منتهية ليست نداءً مسعّراً: كانت تُجمع كما هي فتنقص
  // التكلفة المسجَّلة، وهو عكس اتجاه العدّاد.
  if (typeof meta.costUsd === 'number' && Number.isFinite(meta.costUsd) && meta.costUsd >= 0) {
    acc.costUsd += meta.costUsd;
    acc.pricedCalls += 1;
  }
}

/** هل وقع في هذا الطلب نداء نموذج يستحق كتابة؟ مسار لم ينادِ النموذج لا يكتب شيئاً. */
export function hasUsage(acc: UsageAccumulator): boolean {
  return acc.calls > 0;
}

/**
 * يكتب مجموع الطلب في `usage_daily`.
 *
 * تُستدعى بعد أن يكون الردّ جاهزاً، وفشلها لا يكسر الردّ: `recordProviderUsage`
 * تبتلع أخطاءها بنفسها. تُكتب الوثيقة مرة واحدة للطلب، فعدّاد `pricedTurns`
 * فيها يعني «طلبات مسعّرة» لا «نداءات مسعّرة».
 */
export async function flushUsage(bucket: string, acc: UsageAccumulator): Promise<void> {
  if (!hasUsage(acc)) return;
  await recordProviderUsage(bucket, {
    inputTokens: acc.inputTokens,
    outputTokens: acc.outputTokens,
    costUsd: acc.costUsd,
    priced: acc.pricedCalls > 0,
  });
}

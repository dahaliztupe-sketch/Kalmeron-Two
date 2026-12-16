/**
 * أسعار الرموز كما ينشرها المزوّد، لكل مليون رمز، بالدولار.
 *
 * المصدر: https://ai.google.dev/gemini-api/docs/pricing (مقروء 2026-12-06).
 * الأسعار تتغيّر، ولهذا كل سعر يحمل تاريخ سريانه: نداء اليوم يُحاسب بسعر
 * اليوم، والنداء بعد يناير 2027 يُحاسب بسعر 2027 بلا تعديل كود.
 *
 * البديل القديم كان تقديراً بحروف/4، وهذا لا يصلح للفوترة ولا لمراقبة
 * الاستهلاك، لأن المزوّد يعيد عدّ الرموز الحقيقي في كل استجابة.
 */

import { DEFAULT_MODEL_IDS } from '@/src/lib/model-ids';

export interface ModelPrice {
  /** أول يوم يسري فيه هذا السعر (ISO date). */
  effectiveFrom: string;
  inputPerMTok: number;
  outputPerMTok: number;
  note?: string;
}

/**
 * الجدول مفتاحه معرّف النموذج، لا الطبقة.
 *
 * كان مكتوباً بثلاث طبقات، و`lite` و`flash` كلتاهما تشيران إلى
 * `gemini-3.5-flash-lite` (model-ids.ts)، فالمفتاحان متطابقان: الصف الثاني
 * يمحو الأول بصمت، وسعر `flash` (0.3 / 2.5) لم يُطبَّق على نداء واحد. كل نداء
 * على الطبقتين سُجّل بسعر `lite` (0.25 / 1.5)، أي أن السجل قلّل التكلفة.
 *
 * الآن صف واحد لكل معرّف، و`test/model-pricing.test.ts` يفشل إذا عاد معرّفان
 * إلى الالتقاء بسعرين مختلفين.
 */
export const MODEL_PRICES: Record<string, ModelPrice[]> = {
  // المعرّفات تأتي من مكان واحد؛ لا معرّف نموذج مكتوب هنا بالحرف.
  [DEFAULT_MODEL_IDS.pro]: [
    {
      effectiveFrom: '2026-01-01',
      inputPerMTok: 0.75,
      outputPerMTok: 3.75,
      note: 'سعر مخفّض حتى 2026-12-31',
    },
    { effectiveFrom: '2027-01-01', inputPerMTok: 1.5, outputPerMTok: 7.5 },
  ],
  // `lite` و`flash` يشيران إلى نفس المعرّف، فلهما سعر واحد هو سعر هذا المعرّف.
  [DEFAULT_MODEL_IDS.lite]: [
    { effectiveFrom: '2026-01-01', inputPerMTok: 0.25, outputPerMTok: 1.5 },
  ],
};

/** آخر سعر سارٍ للنموذج في وقت معيّن، أو null إذا كان النموذج غير مسعّر. */
export function priceFor(modelId: string, at: Date = new Date()): ModelPrice | null {
  const rows = MODEL_PRICES[modelId];
  if (!rows || rows.length === 0) return null;
  const day = at.toISOString().slice(0, 10);
  const applicable = rows
    .filter((r) => r.effectiveFrom <= day)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
  return applicable.length > 0 ? applicable[applicable.length - 1] : null;
}

/** تكلفة النداء بالدولار من عدّ الرموز الحقيقي، أو null إن لم يكن مسعّراً. */
export function tokenCostUsd(
  modelId: string,
  inputTokens: number | undefined,
  outputTokens: number | undefined,
  at: Date = new Date(),
): number | null {
  const price = priceFor(modelId, at);
  if (!price) return null;
  const inTok = Number.isFinite(inputTokens) ? Number(inputTokens) : 0;
  const outTok = Number.isFinite(outputTokens) ? Number(outputTokens) : 0;
  const cost = (inTok / 1_000_000) * price.inputPerMTok + (outTok / 1_000_000) * price.outputPerMTok;
  // ستة أرقام كافية؛ نُبقي الصفر ممكناً بدل تحويله إلى null.
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

/**
 * عدّ الرموز من نتيجة المزوّد. AI SDK v5 يسمّيها inputTokens/outputTokens،
 * والإصدارات الأقدم promptTokens/completionTokens — نقرأ الشكلين.
 */
export function readUsage(result: unknown): TokenUsage | null {
  if (!result || typeof result !== 'object') return null;
  const u = (result as { usage?: unknown }).usage;
  if (!u || typeof u !== 'object') return null;
  const raw = u as Record<string, unknown>;
  const num = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  const inputTokens = num(raw.inputTokens) ?? num(raw.promptTokens);
  const outputTokens = num(raw.outputTokens) ?? num(raw.completionTokens);
  const totalTokens = num(raw.totalTokens) ?? (inputTokens !== undefined || outputTokens !== undefined
    ? (inputTokens ?? 0) + (outputTokens ?? 0)
    : undefined);
  if (inputTokens === undefined && outputTokens === undefined && totalTokens === undefined) return null;
  return { inputTokens, outputTokens, totalTokens };
}

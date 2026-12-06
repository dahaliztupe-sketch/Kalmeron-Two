/**
 * سقف وتسجيل لكل استدعاء نموذج لا يمر من الـ gateway.
 *
 * كثير من الوكلاء ينادون `generateText` من حزمة `ai` مباشرة: بلا مهلة، بلا
 * سجل، وبلا أي أثر عند الفشل. النتيجة أن استدعاءً عالقاً يترك الدور صامتاً
 * حتى تقتله مهلة المسار. هذا الغلاف لا يغيّر السلوك: نفس النموذج، نفس
 * الـ prompt، نفس التحليل، نفس الشكل المرجعي — يضيف فقط مهلة وإشارة إلغاء
 * وسطر `llm_call` أو `llm_call_failed`.
 */
import { logger } from '@/src/lib/logger';
import { raceWithCeiling } from './attempt-budget';
import { readUsage, tokenCostUsd } from './pricing';

/** مهلة افتراضية داخل مهلة مسار المحادثة (50 ثانية). */
export const DEFAULT_GUARDED_TIMEOUT_MS = 20_000;

export interface GuardedCallOptions {
  /** اسم الوكيل كما يظهر في السجل. */
  agent: string;
  userId?: string;
  /** سقف هذا الاستدعاء بالمللي ثانية. */
  timeoutMs?: number;
  /** اسم النموذج للتسجيل فقط. */
  model?: string;
  kind?: 'text' | 'object' | 'stream';
}

export async function withModelCeiling<T>(
  call: (signal: AbortSignal) => Promise<T>,
  opts: GuardedCallOptions,
): Promise<T> {
  const timeoutMs =
    opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_GUARDED_TIMEOUT_MS;
  const kind = opts.kind ?? 'text';
  const startedAt = Date.now();
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    const result = await raceWithCeiling(call(signal), timeoutMs, `${opts.agent}:${kind}`);
    // عدّ الرموز موجود في نتيجة المزوّد؛ نُسجّله هنا أيضاً حتى يكون لكل نداء
    // رقم تكلفة حقيقي، لا تقدير بحروف.
    const usage = readUsage(result);
    const pricedCost = usage ? tokenCostUsd(opts.model ?? '', usage.inputTokens, usage.outputTokens) : null;
    logger.info({
      msg: 'llm_call',
      kind,
      agent: opts.agent,
      model: opts.model ?? 'unspecified',
      durationMs: Date.now() - startedAt,
      attempts: 1,
      inputTokens: usage?.inputTokens,
      outputTokens: usage?.outputTokens,
      totalTokens: usage?.totalTokens,
      costUsd: pricedCost ?? undefined,
      costSource: pricedCost === null ? 'unpriced' : 'provider',
      userId: opts.userId || 'guest',
      guarded: true,
    });
    return result;
  } catch (err) {
    logger.warn({
      msg: 'llm_call_failed',
      kind,
      agent: opts.agent,
      model: opts.model ?? 'unspecified',
      durationMs: Date.now() - startedAt,
      attempts: 1,
      timeoutMs,
      userId: opts.userId || 'guest',
      guarded: true,
      error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
    });
    throw err;
  }
}

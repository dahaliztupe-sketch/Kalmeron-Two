/**
 * حقول التكلفة التي يكتبها كل نداء نموذج في سطر `llm_call`.
 *
 * سبب وجود الملف: كانت بعض النداءات (استدعاء الكائنات، withModelCeiling،
 * اقتراحات المتابعة، موجّه اللجنة) تُسجّل رموزاً غير مرئية أو تُخمّن التكلفة من
 * طول النص، فلا يمكن جمع تكلفة دور واحد من سطوره. القاعدة الآن: إمّا أرقام
 * المزوّد نفسه، أو تصريح صريح بأنها غير متاحة — ولا تقدير صامت.
 */
import { readUsage, tokenCostUsd, type TokenUsage } from './pricing';

export type CostSource = 'provider' | 'unpriced' | 'unavailable';

export interface CostFields {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
  costSource: CostSource;
}

/**
 * - `provider`: المزوّد أبلغ عن الرموز والنموذج له سعر منشور → التكلفة رقمية.
 * - `unpriced`: المزوّد أبلغ عن الرموز لكن لا سعر لهذا النموذج في جدولنا.
 * - `unavailable`: لا رموز من المزوّد. لا نخمّنها بالحروف؛ نقولها.
 */
export function costFieldsFor(modelId: string, usage: TokenUsage | null): CostFields {
  if (!usage) return { costSource: 'unavailable' };
  const cost = tokenCostUsd(modelId, usage.inputTokens, usage.outputTokens);
  if (cost === null) {
    return {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      costSource: 'unpriced',
    };
  }
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
    costUsd: cost,
    costSource: 'provider',
  };
}

/** حقول التكلفة من نتيجة نداء خام (بلا تقدير عند الغياب). */
export function costFieldsFromResult(modelId: string, result: unknown): CostFields {
  return costFieldsFor(modelId, readUsage(result));
}

/** مجموع تكلفة دور من سطوره: يجمع ما يحمل رقماً فقط، ويعدّ الباقي. */
export function sumCostUsd(lines: Array<{ costUsd?: number }>): { totalUsd: number; unpricedLines: number } {
  let totalUsd = 0;
  let unpricedLines = 0;
  for (const line of lines) {
    if (typeof line.costUsd === 'number' && Number.isFinite(line.costUsd)) totalUsd += line.costUsd;
    else unpricedLines += 1;
  }
  return { totalUsd: Math.round(totalUsd * 1_000_000) / 1_000_000, unpricedLines };
}

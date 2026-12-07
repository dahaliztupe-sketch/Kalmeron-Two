/**
 * تصنيف مخرج المجلس — الفشل يجب أن يُعامل كفشل لا كجواب.
 *
 * العقد المالي: أي دور لا يصل إلى جواب حقيقي يجب أن ينتهي بحدث `error` مع
 * استرداد، لا بـ `done` مع خصم. `runCouncilSafe` يعيد نص اعتذار عند الفشل،
 * وهذا النص ليس جواباً — لذلك نصنّفه هنا صراحةً بدل مطابقة نص الاعتذار.
 */

export type CouncilOutcome =
  | { kind: 'answer'; text: string; source: 'council' | 'direct' | 'draft' | 'fallback' }
  | { kind: 'failure'; reason: string };

export interface CouncilOutcomeInput {
  /** هل أعاد المجلس نتيجة فعلية؟ (`runCouncilSafe().result` غير معرّف عند الفشل) */
  hasResult: boolean;
  /** نص المجلس — اعتذار عندما يكون hasResult=false */
  markdown: string;
  /** مسودة الوكيل التي قد تصلح كجواب جزئي */
  draft?: string;
  /** مخرج بديل جاهز */
  fallback?: string;
  /** true فقط عندما يكون fallback جواباً حقيقياً (وليس اعتذاراً) */
  fallbackIsAnswer?: boolean;
  /** سبب الفشل كما أعاده المجلس */
  error?: string;
}

export function classifyCouncilOutcome(input: CouncilOutcomeInput): CouncilOutcome {
  if (input.hasResult) return { kind: 'answer', text: input.markdown, source: 'council' };
  if (input.draft) return { kind: 'answer', text: input.draft, source: 'draft' };
  if (input.fallbackIsAnswer && input.fallback) {
    return { kind: 'answer', text: input.fallback, source: 'fallback' };
  }
  return { kind: 'failure', reason: input.error || 'council_no_result' };
}

export interface DirectOutcomeInput {
  /** النص الذي أعاده النداء المباشر، فارغاً إن فشل أو عاد خالياً */
  text?: string;
  /** مسودة الوكيل: جواب حقيقي ولو فشل النداء المباشر — نجاح جزئي يُحتسب */
  draft?: string;
  /** مخرج بديل جاهز */
  fallback?: string;
  /** true فقط عندما يكون fallback جواباً حقيقياً (وليس اعتذاراً) */
  fallbackIsAnswer?: boolean;
}

/**
 * تصنيف مخرج النداء المباشر (المجلس مغلق). نفس العقد: نص الاعتذار ليس جواباً.
 * المسودة أو المخرج البديل المعلن جوابان حقيقيان ولو فشل النداء، فلا يُردّ
 * دورٌ فيه نجاح جزئي. ولا شيء غير ذلك = فشل، ليُسترد الدور.
 */
export function classifyDirectOutcome(input: DirectOutcomeInput): CouncilOutcome {
  const text = (input.text ?? '').trim();
  if (text) return { kind: 'answer', text, source: 'direct' };
  const draft = (input.draft ?? '').trim();
  if (draft) return { kind: 'answer', text: draft, source: 'draft' };
  const fallback = input.fallback ?? '';
  if (input.fallbackIsAnswer && fallback.trim()) {
    return { kind: 'answer', text: fallback, source: 'fallback' };
  }
  return { kind: 'failure', reason: 'direct_no_answer' };
}

/** خطأ يعني أن الدور فشل فعلاً ويجب أن ينتهي باسترداد. */
export class AgentFailureError extends Error {
  readonly agent: string;
  readonly reason: string;

  constructor(agent: string, reason: string) {
    super(`${agent} failed: ${reason}`);
    this.name = 'AgentFailureError';
    this.agent = agent;
    this.reason = reason;
  }
}

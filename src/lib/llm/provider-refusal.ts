/**
 * تصنيف رفض المزوّد (429 / حصة / تجاوز حد) بشكل واحد يستخدمه المجلس والمسار.
 *
 * رفض المزوّد ليس مهلة ولا مشكلة اتصال: المزوّد ردّ ورفض. الخلط بينهما كان
 * يجعل الواجهة تقول للمستخدم "انتهت مهلة الاتصال" بينما السبب الحقيقي رفض
 * حصة — وهذا ما يجب ألا يحدث.
 */

export interface ProviderRefusal {
  /** حالة HTTP كما وصلت من المزوّد، إن وُجدت. */
  status?: number;
  /** سبب الرفض كما صاغه المزوّد، مختصراً. */
  reason: string;
}

const REFUSAL_RE =
  /(quota|rate.?limit|resource.?exhausted|too many requests|exceeded your current quota|429)/i;

/**
 * يقرأ الرفض من الخطأ أو من سلسلة أسبابه. يعيد null عندما لا يكون رفضاً.
 */
export function providerRefusal(err: unknown, depth = 0): ProviderRefusal | null {
  if (!err || depth > 4) return null;
  if (typeof err === 'string') {
    return REFUSAL_RE.test(err) ? { reason: err.slice(0, 400) } : null;
  }
  if (typeof err !== 'object') return null;

  const e = err as {
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
    responseBody?: unknown;
    data?: unknown;
    cause?: unknown;
  };

  const status =
    typeof e.status === 'number'
      ? e.status
      : typeof e.statusCode === 'number'
        ? e.statusCode
        : undefined;
  const message = typeof e.message === 'string' ? e.message : '';
  const body =
    typeof e.responseBody === 'string'
      ? e.responseBody
      : e.data !== undefined
        ? (() => {
            try {
              return JSON.stringify(e.data);
            } catch {
              return '';
            }
          })()
        : '';

  if (status === 429 || REFUSAL_RE.test(message) || REFUSAL_RE.test(body)) {
    return {
      status,
      reason: (message || body || 'provider refused the request').slice(0, 400),
    };
  }

  return providerRefusal(e.cause, depth + 1);
}

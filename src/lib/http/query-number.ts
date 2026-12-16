/**
 * رقم من الـquery string، مرة واحدة وبحدود.
 *
 * `Math.min(Number(v), 50)` تبدو حماية وليست كذلك: `Number('abc')` هو `NaN`،
 * و`Math.min(NaN, 50)` هو `NaN`، و`Math.max(1, NaN)` هو `NaN` كذلك. الرقم
 * يصل إلى Firestore في `.limit(NaN)` أو `.limit(-5)` فيرمي، فيصير خطأ مستخدم
 * في المعامل خطأ 500 من الخادم. ولا سقف أدنى في معظم المواضع، فـ`-5` يمرّ.
 *
 * هذه الدالة: غياب القيمة أو قيمة ليست رقماً ⇒ الافتراضي، وأي رقم ⇒ مقصوص
 * بين الحدّين.
 */
export interface QueryIntOptions {
  min: number;
  max: number;
  fallback: number;
}

export function queryInt(value: string | null | undefined, opts: QueryIntOptions): number {
  if (value === null || value === undefined) return opts.fallback;
  const trimmed = value.trim();
  if (trimmed === '') return opts.fallback;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return opts.fallback;
  return Math.min(Math.max(Math.trunc(n), opts.min), opts.max);
}

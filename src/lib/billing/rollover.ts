/**
 * الترحيل عند التصفير الشهري.
 *
 * كانت القاعدة: `min(الترحيل + غير المستهلك, حدّ الخطة × 2)`. السقف منطقي
 * للتراكم الشهري العادي، لكنه يمحو رصيداً مدفوعاً: بعد قرار 2026-12-07 ينتقل
 * فائض التخفيض إلى الترحيل (محفظة مؤسس 5,000 تهبط إلى free فتصبح 4,900 في
 * الترحيل)، والسقف 2×100 = 200 كان سيقتطع 4,700 منها في أول تصفير شهري — أي
 * أن قرار «الرصيد المدفوع لا يُحرَق» كان سيُلغى بعد ثلاثين يوماً.
 *
 * القاعدة الآن: السقف يحكم الإضافة الشهرية وحدها، ولا يقتطع ما هو موجود.
 */
export function nextRollover(input: {
  rolledOverCredits?: number | null;
  unusedMonthly?: number | null;
  monthlyLimit?: number | null;
}): number {
  const rolled = Number.isFinite(input.rolledOverCredits as number)
    ? Math.max(0, Number(input.rolledOverCredits))
    : 0;
  const unused = Number.isFinite(input.unusedMonthly as number)
    ? Math.max(0, Number(input.unusedMonthly))
    : 0;
  const limit = Number.isFinite(input.monthlyLimit as number)
    ? Math.max(0, Number(input.monthlyLimit))
    : 0;
  const cap = limit * 2;
  return Math.max(rolled, Math.min(rolled + unused, cap));
}

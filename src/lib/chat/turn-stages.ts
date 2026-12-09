/**
 * علامات التوقيت التي يسجّلها مسار المحادثة، بصيغة تصلح لوثيقة الدور.
 *
 * السبب: المسار يقيس مراحله (`auth`, `credits`, `context`, `stream_open`,
 * `first_delta`, `end`) ويكتبها في سطر سجل واحد. قراءة ذلك السطر تحتاج وصولاً
 * إلى سجل التشغيل، فبقي سؤال «أين تذهب الثواني» يُجاب بالحساب من الخارج:
 * 3.14 ثانية دافئ مقابل 11.69 بارداً، والفرق منسوب إلى الإقلاع بلا قياس داخلي.
 * هذه العلامات تُكتب الآن على وثيقة الدور نفسها، فدور واحد يُقرأ بلا سجل.
 *
 * القيود: أسماء محدودة الطول، أرقام صحيحة غير سالبة فقط، سقف لعدد العلامات.
 * لا معرّف مستخدم ولا محتوى رسالة — أسماء مراحل وأزمنة، لا شيء آخر.
 */

const MAX_STAGES = 24;
const NAME = /^[a-z][a-z0-9_]{0,23}$/;

export function sanitizeStages(timing: Record<string, unknown> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!timing || typeof timing !== "object") return out;
  let kept = 0;
  for (const [key, value] of Object.entries(timing)) {
    if (kept >= MAX_STAGES) break;
    if (!NAME.test(key)) continue;
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (value < 0) continue;
    out[key] = Math.round(value);
    kept += 1;
  }
  return out;
}

/** مجموع الزمن حتى آخر علامة، للتأكد من أن العلامات متسقة مع المدة الكلية. */
export function stagesTotalMs(stages: Record<string, number> | null | undefined): number | null {
  if (!stages) return null;
  const values = Object.values(stages);
  if (values.length === 0) return null;
  return Math.max(...values);
}

/**
 * أول نص يصل إلى المستخدم: علامة واحدة، سواء جاء متدفقاً من النموذج أو دفعة
 * واحدة عند نهاية الرسم. المسار الثاني (نص كامل عند `on_chain_end`) كان يرسل
 * الجواب بلا علامة، فدور حقيقي على الإنتاج (2026-12-09) لم يحمل `first_delta`
 * ولا `first_value`، وبقي زمن أول رمز مجهولاً في الدور الذي لا يتدفّق.
 */
export function isFirstDelivery(alreadyDelivered: number, incoming: number): boolean {
  return alreadyDelivered === 0 && incoming > 0;
}

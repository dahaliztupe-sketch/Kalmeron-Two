/**
 * من يملك معرّف تتبّع التفويض.
 *
 * `GET /api/delegate/stream?traceId=...` يفتح بثّاً لأحداث التفويض، والأحداث
 * تحمل ما دار بين الوكلاء. المسار كان يتحقق من أن `traceId` ليس `'all'` إلا
 * لمشرف منصة، ولم يسأل من صاحب هذا المعرّف: من يملك المعرّف يقرأ البثّ.
 *
 * المعرّف عشوائي بما يكفي (`dlg_<ts>_<12 hex>`) لكنه يظهر في الروابط وسجلات
 * الخادم، والعشوائية ليست تصريحاً. الخريطة هنا تسجّل صاحب كل معرّف لحظة بدء
 * التفويض، والمسار يقارنها بالطالب.
 *
 * الخريطة في الذاكرة لأن ناقل الأحداث نفسه في الذاكرة: البثّ لا يعمل أصلاً عبر
 * نسختين، فحالة `unknown` تعني "نسخة أخرى" أو "معرّف لم يبدأ" — والمسار يتركها
 * كما كانت حتى لا يقطع بثّاً مشروعاً. المعروف والمخالف يُرفض.
 */
const TTL_MS = 30 * 60 * 1000;

const owners = new Map<string, { uid: string; expiresAt: number }>();

function prune(now: number): void {
  for (const [traceId, entry] of owners) {
    if (entry.expiresAt <= now) owners.delete(traceId);
  }
}

export function registerTraceOwner(traceId: string, uid: string, now = Date.now()): void {
  if (!traceId || !uid) return;
  prune(now);
  owners.set(traceId, { uid, expiresAt: now + TTL_MS });
}

/** صاحب المعرّف، أو null إذا لم يُسجَّل على هذه النسخة أو انتهت مدته. */
export function getTraceOwner(traceId: string, now = Date.now()): string | null {
  const entry = owners.get(traceId);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    owners.delete(traceId);
    return null;
  }
  return entry.uid;
}

/** للاختبارات: تُفرّغ الخريطة. */
export function resetTraceOwners(): void {
  owners.clear();
}

/**
 * عدّاد استهلاك يومي لكل مستخدم ولكل نموذج، يُحجز قبل الإرسال لا بعده.
 *
 * السبب: سقف المزوّد يومي ومشترك بين كل مستخدمي المشروع. بلا عدّاد لكل مستخدم
 * يستطيع مستخدم واحد أن يستهلك يوم الجميع، وكل من بعده يحصل على رفض 429.
 * الحجز المسبق يسمح بتنزيل الطلب إلى النموذج الأخف قبل الإرسال بدلاً من
 * انتظار الرفض ثم التعامل معه.
 */

export interface UsageStore {
  /** عدّادات اليوم لهذا المستخدم: { pro: 3, pro_downgraded: 1 }. */
  read(userId: string, day: string): Promise<Record<string, number>>;
  increment(userId: string, day: string, field: string, by: number): Promise<void>;
}

/** حصة المستخدم الواحد من نداءات PRO في اليوم. قابلة للتعديل بالبيئة. */
export function proDailyAllowance(env: Record<string, string | undefined> = process.env): number {
  const raw = Number(env.KALMERON_PRO_DAILY_ALLOWANCE);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 4;
}

/** هل هذا المعرّف نموذج PRO (المكلف) أم النموذج الأخف؟ */
export function isProModelId(modelId: string): boolean {
  if (!modelId) return false;
  if (/lite/i.test(modelId)) return false;
  return /pro/i.test(modelId) || /3\.8-flash/.test(modelId);
}


/** سقف زمني لمكالمة المخزن: العدّاد لا يبطئ الدور ولا يعلّقه. */
const LEDGER_TIMEOUT_MS = 400;

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('ledger_timeout')), ms)),
  ]);
}

export interface Reservation {
  /** النموذج الذي سيُرسل فعلاً. */
  modelId: string;
  /** true عندما نُزّل الطلب إلى النموذج الأخف لأن حصة المستخدم انتهت. */
  downgraded: boolean;
  /** عدد نداءات PRO المحجوزة لهذا المستخدم اليوم قبل هذا النداء. */
  usedBefore: number;
  /** مصدر العدّاد: firestore، أو none عندما تعذّر الوصول (فشل مفتوح). */
  store: 'firestore' | 'none';
}

const memoryCounts = new Map<string, Record<string, number>>();

/** عدّاد في الذاكرة، يُستخدم فقط عندما لا يوجد مخزن دائم (اختبارات أو عطل). */
export const memoryStore: UsageStore = {
  async read(userId, day) {
    return { ...(memoryCounts.get(`${userId}:${day}`) ?? {}) };
  },
  async increment(userId, day, field, by) {
    const key = `${userId}:${day}`;
    const row = memoryCounts.get(key) ?? {};
    row[field] = (row[field] ?? 0) + by;
    memoryCounts.set(key, row);
  },
};

/**
 * يحجز نداءً واحداً. يعيد النموذج الذي يجب إرساله: الأصلي إن كانت الحصة باقية،
 * أو النموذج الأخف إن نفدت. أي عطل في المخزن لا يمنع النداء (فشل مفتوح) لكنه
 * يظهر في الحقول المُعادة حتى يُسجَّل.
 */
export async function reserveModelCall(opts: {
  userId?: string;
  modelId: string;
  lighterModelId: string;
  allowance?: number;
  store?: UsageStore;
  now?: Date;
}): Promise<Reservation> {
  const userId = opts.userId || 'guest';
  if (!isProModelId(opts.modelId) || opts.modelId === opts.lighterModelId) {
    return { modelId: opts.modelId, downgraded: false, usedBefore: 0, store: 'none' };
  }

  const day = (opts.now ?? new Date()).toISOString().slice(0, 10);
  const allowance = opts.allowance ?? proDailyAllowance();
  const store = opts.store ?? (await firestoreStore());

  if (!store) {
    return { modelId: opts.modelId, downgraded: false, usedBefore: 0, store: 'none' };
  }

  try {
    const counts = await withDeadline(store.read(userId, day), LEDGER_TIMEOUT_MS);
    const used = counts.pro ?? 0;
    if (used >= allowance) {
      await withDeadline(store.increment(userId, day, 'pro_downgraded', 1), LEDGER_TIMEOUT_MS);
      return { modelId: opts.lighterModelId, downgraded: true, usedBefore: used, store: 'firestore' };
    }
    await withDeadline(store.increment(userId, day, 'pro', 1), LEDGER_TIMEOUT_MS);
    return { modelId: opts.modelId, downgraded: false, usedBefore: used, store: 'firestore' };
  } catch {
    // تعذّر الحجز: نسمح بالنداء بدل إفشال الدور، ونعلن أن المخزن غائب.
    return { modelId: opts.modelId, downgraded: false, usedBefore: 0, store: 'none' };
  }
}

/**
 * مخزن Firestore. يُستخدم في الإنتاج فقط: في الاختبارات والتطوير يكون المخزن
 * في الذاكرة، لأن كل نداء في الاختبار كان سيحاول الوصول إلى Firestore بلا
 * بيانات اعتماد فيعلّق الاختبارات.
 */
async function firestoreStore(): Promise<UsageStore | null> {
  if (process.env.NODE_ENV !== 'production') return null;
  try {
    const { adminDb } = await import('@/src/lib/firebase-admin');
    if (!adminDb) return null;
    const collection = adminDb.collection('llm_usage');
    return {
      async read(userId, day) {
        const doc = await collection.doc(`${userId}_${day}`).get();
        const data = doc.exists ? (doc.data() as Record<string, unknown>) : {};
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(data ?? {})) {
          if (typeof v === 'number') out[k] = v;
        }
        return out;
      },
      async increment(userId, day, field, by) {
        const { FieldValue } = await import('firebase-admin/firestore');
        await collection.doc(`${userId}_${day}`).set(
          { [field]: FieldValue.increment(by), updatedAt: new Date().toISOString() },
          { merge: true },
        );
      },
    };
  } catch {
    return null;
  }
}

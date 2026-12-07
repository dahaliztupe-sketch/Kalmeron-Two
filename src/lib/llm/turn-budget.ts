/**
 * رصيد الأسئلة الشهري لكل مستخدم، محجوز قبل الإرسال لا بعده.
 *
 * سبب وجود الملف: لا شيء كان يحدّ عدد الأدوار شهرياً. الأرصدة تُخصم لكل دور،
 * لكن بلا عدّاد شهري مستقل لا يمكن أن نقول للمستخدم "انتهى رصيدك هذا الشهر"
 * ولا أن نمنع دوراً قبل أن يكلّف. هنا العدّاد نفسه، بنمط `quota-ledger`
 * (نفس مجموعة llm_usage، مفتاح شهري بدل يومي، حجز قبل الإرسال، فشل مفتوح
 * إن تعذّر المخزن مع تسجيل ذلك).
 *
 * كل القيم من الإعدادات. الافتراضي مشتق من أرصدة الخطط الحالية (رصيد الشهر ÷
 * سعر الدور بالأرصدة) حتى لا يتغيّر أي رقم حي: تغييره قرار صاحب المنتج.
 */
import { PLANS, type PlanId } from '@/src/lib/billing/plans';

/**
 * سعر الدور الواحد بالأرصدة — نفس الرقم الذي يخصمه مسار المحادثة اليوم.
 * رصيد واحد = رسالة واحدة، وهو الوحدة التي تعرضها كل الأسطح.
 */
export const DEFAULT_CREDITS_PER_TURN = 1;

/** عدد الأدوار التي يستهلكها دور لجنة واحدة حين تُفعَّل اللجنة. */
export const DEFAULT_COUNCIL_TURN_COST = 3;

export interface TurnPeriod {
  /** YYYY-MM */
  key: string;
  /** أول لحظة في الشهر التالي، ISO — تاريخ التجديد الذي يُعرض للمستخدم. */
  resetsAt: string;
}

/** مفتاح الشهر وتاريخ تجديده، بتوقيت UTC. */
export function turnPeriod(at: Date = new Date()): TurnPeriod {
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth();
  const key = `${year}-${String(month + 1).padStart(2, '0')}`;
  const next = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0));
  return { key, resetsAt: next.toISOString() };
}

function envNumber(env: Record<string, string | undefined>, name: string): number | null {
  const raw = Number(env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : null;
}

/**
 * سقف الأدوار الشهري المعلن للخطط المدفوعة، قرار صاحب المنتج:
 * 246 للمبتدئ (199 ج.م)، 493 للمحترف (399 ج.م)، 1235 للمؤسس (999 ج.م).
 * هذه أرقام سقف لا أسعار ولا أرصدة: أسعار الخطط وأرصدتها لم تُلمس.
 * الخطة المجانية ليست في القرار، فتبقى مشتقة من رصيدها (100 ÷ 1 = 100).
 */
export const MONTHLY_TURN_DEFAULTS: Partial<Record<PlanId, number>> = {
  starter: 246,
  pro: 493,
  founder: 1235,
};

/**
 * رصيد الأدوار الشهري لخطة. الإعدادات تسبق كل شيء:
 * `KALMERON_MONTHLY_TURNS_FREE` / `_STARTER` / `_PRO` / `_FOUNDER`.
 * ثم السقف المعلن أعلاه، ثم الاشتقاق من الأرصدة كما كان.
 */
export function monthlyTurnBudget(
  planId: PlanId,
  env: Record<string, string | undefined> = process.env,
): number {
  const override = envNumber(env, `KALMERON_MONTHLY_TURNS_${planId.toUpperCase()}`);
  if (override !== null) return override;
  const declared = MONTHLY_TURN_DEFAULTS[planId];
  if (typeof declared === 'number') return declared;
  const creditsPerTurn =
    envNumber(env, 'KALMERON_CREDITS_PER_TURN') ?? DEFAULT_CREDITS_PER_TURN;
  const plan = PLANS[planId] ?? PLANS.free;
  const monthly = Number(plan.monthlyCredits);
  if (!Number.isFinite(monthly) || monthly <= 0) return 0;
  return Math.max(0, Math.floor(monthly / creditsPerTurn));
}

/** تكلفة دور اللجنة بالأدوار. */
export function councilTurnCost(env: Record<string, string | undefined> = process.env): number {
  return envNumber(env, 'KALMERON_COUNCIL_TURN_COST') ?? DEFAULT_COUNCIL_TURN_COST;
}

/** اللجنة خلف مفتاح، مغلق افتراضياً: لا تُعرض ولا تُستهلك حتى يُفعَّل. */
export function councilEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env['KALMERON_COUNCIL_ENABLED'] === '1';
}

export interface TurnStore {
  read(userId: string, period: string): Promise<number>;
  increment(userId: string, period: string, by: number): Promise<void>;
}

const memoryCounts = new Map<string, number>();

/** مخزن في الذاكرة للاختبارات وعند تعذّر Firestore. */
export const memoryTurnStore: TurnStore = {
  async read(userId, period) {
    return memoryCounts.get(`${userId}:${period}`) ?? 0;
  },
  async increment(userId, period, by) {
    const key = `${userId}:${period}`;
    memoryCounts.set(key, (memoryCounts.get(key) ?? 0) + by);
  },
};

/**
 * سقف زمني للمخزن. المحاولة الأولى أطول: بداية باردة تعني تهيئة Firebase
 * وفتح قناة gRPC، وهذا يتجاوز 400ms بسهولة، فكان العدّاد يسقط إلى الفشل
 * المفتوح في أول دور بعد كل نشر. المحاولة الثانية قصيرة لأن الاتصال صار دافئاً.
 */
const STORE_COLD_TIMEOUT_MS = 1500;
const STORE_TIMEOUT_MS = 400;

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('turn_store_timeout')), ms)),
  ]);
}

/**
 * مخزن Firestore: نفس مجموعة llm_usage، مستند لكل مستخدم لكل شهر.
 * المفتاح الشهري هو ما يجعل العدّاد يتجدّد: شهر جديد = مستند جديد = صفر.
 */
async function firestoreTurnStore(): Promise<TurnStore | null> {
  if (process.env.NODE_ENV !== 'production') return null;
  try {
    const { adminDb } = await import('@/src/lib/firebase-admin');
    if (!adminDb) return null;
    const collection = adminDb.collection('llm_usage');
    return {
      async read(userId, period) {
        const doc = await collection.doc(`${userId}_m_${period}`).get();
        const data = doc.exists ? (doc.data() as Record<string, unknown>) : {};
        const turns = Number(data['turns'] ?? 0);
        return Number.isFinite(turns) ? turns : 0;
      },
      async increment(userId, period, by) {
        const { FieldValue } = await import('firebase-admin/firestore');
        await collection.doc(`${userId}_m_${period}`).set(
          { turns: FieldValue.increment(by), updatedAt: new Date().toISOString() },
          { merge: true },
        );
      },
    };
  } catch {
    return null;
  }
}

export interface TurnReservation {
  allowed: boolean;
  /**
   * true حين تعذّر العدّاد بعد محاولة إعادة: سُمح بالدور (فشل مفتوح) لكن الرقم
   * لم يُزد. يُسجَّل سطراً منفصلاً قابلاً للعدّ بدل أن يمرّ صامتاً.
   */
  degraded?: boolean;
  /** عدد الأدوار المستخدمة قبل هذا الطلب. */
  used: number;
  limit: number;
  remaining: number;
  period: string;
  resetsAt: string;
  store: 'firestore' | 'memory' | 'none';
  /** سبب تعذّر العدّاد، للتشخيص في السطر المسجّل. */
  degradedCause?: string;
}

/**
 * يحجز `turns` من رصيد الشهر. يعيد `allowed: false` عند النفاد — لا يرمي،
 * لأن النفاد حالة متوقعة للمستخدم لا خطأ في الخادم.
 */
export async function reserveTurns(opts: {
  userId: string;
  turns?: number;
  planId?: PlanId;
  limit?: number;
  store?: TurnStore;
  now?: Date;
}): Promise<TurnReservation> {
  const turns = Math.max(1, Math.floor(opts.turns ?? 1));
  const period = turnPeriod(opts.now ?? new Date());
  const limit = opts.limit ?? monthlyTurnBudget(opts.planId ?? 'free');
  const store = opts.store ?? (await firestoreTurnStore());
  const storeKind: TurnReservation['store'] = opts.store
    ? 'memory'
    : store
      ? 'firestore'
      : 'none';

  if (!store) {
    // تعذّر المخزن: نسمح بالدور بدل إفشاله (فشل مفتوح)، ونعلن أن العدّاد غائب.
    return { allowed: true, used: 0, limit, remaining: limit, period: period.key, resetsAt: period.resetsAt, store: 'none' };
  }

  const attempt = async (s: TurnStore, timeoutMs: number): Promise<TurnReservation> => {
    const used = await withDeadline(s.read(opts.userId, period.key), timeoutMs);
    if (limit <= 0) {
      return { allowed: false, used, limit, remaining: 0, period: period.key, resetsAt: period.resetsAt, store: storeKind };
    }
    if (used + turns > limit) {
      return {
        allowed: false,
        used,
        limit,
        remaining: Math.max(0, limit - used),
        period: period.key,
        resetsAt: period.resetsAt,
        store: storeKind,
      };
    }
    await withDeadline(s.increment(opts.userId, period.key, turns), timeoutMs);
    return {
      allowed: true,
      used,
      limit,
      remaining: Math.max(0, limit - (used + turns)),
      period: period.key,
      resetsAt: period.resetsAt,
      store: storeKind,
    };
  };

  let cause = 'unknown';
  try {
    return await attempt(store, STORE_COLD_TIMEOUT_MS);
  } catch (e) {
    cause = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  }
  // محاولة واحدة أخرى بمخزن جديد، بمهلة قصيرة لأن الاتصال صار دافئاً.
  try {
    const retryStore = opts.store ?? (await firestoreTurnStore());
    if (retryStore) return await attempt(retryStore, STORE_TIMEOUT_MS);
  } catch (e) {
    cause = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  }
  // تعذّر المخزن بعد محاولتين: لا نُعفي الدور. نعدّه في الذاكرة لهذه النسخة
  // ونعلن التدهور، فيكلّف الدور شيئاً ويستطيع الرفض عند بلوغ السقف. الإعفاء
  // الصامت كان يجعل كل بداية باردة سقفاً غير مُنفَّذ.
  const memoryUsed = await memoryTurnStore.read(opts.userId, period.key);
  const degraded = { degraded: true, degradedCause: cause } as const;
  if (limit <= 0 || memoryUsed + turns > limit) {
    return {
      allowed: false,
      used: memoryUsed,
      limit,
      remaining: Math.max(0, limit - memoryUsed),
      period: period.key,
      resetsAt: period.resetsAt,
      store: 'memory',
      ...degraded,
    };
  }
  await memoryTurnStore.increment(opts.userId, period.key, turns);
  return {
    allowed: true,
    used: memoryUsed,
    limit,
    remaining: Math.max(0, limit - (memoryUsed + turns)),
    period: period.key,
    resetsAt: period.resetsAt,
    store: 'memory',
    ...degraded,
  };
}

/**
 * يُرجع أدواراً حُجزت لدور لم يُنتج جواباً.
 *
 * الحجز يحدث قبل الإرسال، والفشل بعده لا يُلغي الحجز من نفسه، فيبقى الدور
 * محسوباً على المستخدم مقابل لا شيء. هذا ما يكتشفه المستخدم في أول أسبوع.
 * لا يرمي ولا يعطّل شيئاً: تعذّر الإرجاع يُسجَّل ولا يمنع الرد.
 */
export async function releaseTurns(opts: {
  userId: string;
  turns: number;
  now?: Date;
  store?: TurnStore;
}): Promise<{ released: boolean; cause?: string }> {
  const turns = Math.max(1, Math.floor(opts.turns));
  const period = turnPeriod(opts.now ?? new Date());
  try {
    const store = opts.store ?? (await firestoreTurnStore());
    if (!store) return { released: false, cause: 'no_store' };
    await withDeadline(store.increment(opts.userId, period.key, -turns), STORE_TIMEOUT_MS);
    return { released: true };
  } catch (e) {
    return { released: false, cause: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}

/** الرصيد المتبقي بلا حجز — للعرض في الواجهة. */
export async function readTurnBalance(opts: {
  userId: string;
  planId?: PlanId;
  limit?: number;
  store?: TurnStore;
  now?: Date;
}): Promise<{
  used: number;
  limit: number;
  remaining: number;
  period: string;
  resetsAt: string;
  /** false حين تعذّر العدّاد: الرقم المعروض ليس الرصيد الحقيقي. */
  available: boolean;
}> {
  const period = turnPeriod(opts.now ?? new Date());
  const limit = opts.limit ?? monthlyTurnBudget(opts.planId ?? 'free');
  const store = opts.store ?? (await firestoreTurnStore());
  if (!store) {
    return { used: 0, limit, remaining: limit, period: period.key, resetsAt: period.resetsAt, available: false };
  }
  try {
    const used = await withDeadline(store.read(opts.userId, period.key), STORE_COLD_TIMEOUT_MS);
    return {
      used,
      limit,
      remaining: Math.max(0, limit - used),
      period: period.key,
      resetsAt: period.resetsAt,
      available: true,
    };
  } catch {
    return { used: 0, limit, remaining: limit, period: period.key, resetsAt: period.resetsAt, available: false };
  }
}

/**
 * رسالة النفاد: ما انتهى، ومتى يتجدّد، وأن شيئاً لم يُفقد. لا خطأ ولا 500 —
 * الدور لم يبدأ أصلاً، فلا شيء يضيع.
 */
export function turnBudgetMessage(reservation: { limit: number; resetsAt: string }): string {
  const date = reservation.resetsAt.slice(0, 10);
  return `انتهى رصيد الأسئلة لهذا الشهر (${reservation.limit} سؤالاً). يتجدّد في ${date}. لم يُفقد أي شيء من بياناتك، وكل ما بنيته محفوظ، وبقية المنصة تعمل الآن.`;
}

/**
 * سقف طلبات يومي على مستوى المشروع كله، لا على مستوى المستخدم.
 *
 * السبب: المزوّد على الخطة المجانية، وسقفه اليومي مشترك بين كل من يستخدم
 * المشروع. `reserveModelCall` في `quota-ledger.ts` يحمي المستخدم من نفسه
 * (حصة PRO لكل مستخدم)، لكنه لا يمنع عشرة مستخدمين من استهلاك يوم الجميع
 * قبل الظهر. هذا الملف هو الحاجز الثاني: عدّاد واحد لكل يوم، يُقرأ قبل كل
 * نداء نموذج، فإذا نفد السقف توقف المشروع عن الإرسال بدل أن يستهلك رصيداً
 * لا يملكه ويحصل كل مستخدم على رفض 429 بلا تفسير.
 *
 * الفشل مفتوح: إذا تعذّر الوصول إلى المخزن لا نمنع النداء، لأن تعطيل المنتج
 * بسبب عدّاد أسوأ من تجاوز سقف. يُعلَن ذلك في الحقل `store` ليُسجَّل.
 */

/** سقف الطلبات اليومي للمشروع. الافتراضي 450 من أصل 500 يترك هامشاً للـ retry. */
export function projectDailyCap(env: Record<string, string | undefined> = process.env): number {
  const raw = Number(env.KALMERON_PROJECT_DAILY_REQUESTS);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 450;
}

export interface ProjectUsageStore {
  /** عدد الطلبات المسجّلة لهذا اليوم. */
  read(day: string): Promise<number>;
  /** يزيد العدّاد بمقدار واحد ويعيد القيمة الجديدة إن أمكن. */
  increment(day: string): Promise<void>;
}

export interface ProjectBudget {
  allowed: boolean;
  used: number;
  cap: number;
  /** بداية اليوم التالي بتوقيت UTC، وهو وقت عودة السقف. */
  resetsAt: Date;
  store: 'firestore' | 'memory' | 'none';
  /**
   * true حين تعذّر المخزن الحقيقي فحُسب الطلب في الذاكرة. الطلب يكلّف شيئاً
   * دائماً: العدّاد المحلي يزيد، وقد يبلغ السقف فيُرفض. ما لم يعد يحدث هو أن
   * يمرّ طلب بلا عدّ إطلاقاً.
   */
  degraded?: boolean;
  degradedCause?: string;
}

const LEDGER_TIMEOUT_MS = 400;

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('ledger_timeout')), ms)),
  ]);
}

const memoryCounts = new Map<string, number>();

export const memoryProjectStore: ProjectUsageStore = {
  async read(day) {
    return memoryCounts.get(day) ?? 0;
  },
  async increment(day) {
    memoryCounts.set(day, (memoryCounts.get(day) ?? 0) + 1);
  },
};

/** يوم UTC، لأن سقف المزوّد اليومي يُصفَّر عند منتصف ليل المحيط الهادئ ويُحسب هنا بسقفنا الخاص. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function nextUtcMidnight(now: Date): Date {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return next;
}

/**
 * يحجز طلباً واحداً من سقف المشروع. يعيد `allowed: false` عندما يكون اليوم قد
 * استُهلك، مع وقت العودة.
 */
export async function takeProjectRequest(opts: {
  cap?: number;
  store?: ProjectUsageStore;
  now?: Date;
} = {}): Promise<ProjectBudget> {
  const now = opts.now ?? new Date();
  const day = utcDay(now);
  const cap = opts.cap ?? projectDailyCap();
  const resetsAt = nextUtcMidnight(now);
  const injected = opts.store;
  const store = injected ?? (await firestoreStore());

  if (!store) {
    return { allowed: true, used: 0, cap, resetsAt, store: 'none' };
  }
  // مخزن مُحقَن = اختبارات أو استدعاء مباشر؛ المخزن الحقيقي هو Firestore.
  const label: ProjectBudget['store'] = injected ? 'memory' : 'firestore';

  try {
    const used = await withDeadline(store.read(day), LEDGER_TIMEOUT_MS);
    if (used >= cap) {
      return { allowed: false, used, cap, resetsAt, store: label };
    }
    await withDeadline(store.increment(day), LEDGER_TIMEOUT_MS);
    return { allowed: true, used: used + 1, cap, resetsAt, store: label };
  } catch (err) {
    // تعذّر المخزن الحقيقي: لا نُعفي الطلب (الإعفاء الصامت هو كيف يصير كل
    // بداية باردة سقفاً غير مُنفَّذ)، بل نعدّه في الذاكرة ونعلن التدهور.
    // العدّاد المحلي لا يرى بقية النسخ، لكنه يكلّف شيئاً ويستطيع الرفض.
    const cause = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    const used = await memoryProjectStore.read(day);
    if (used >= cap) {
      return { allowed: false, used, cap, resetsAt, store: 'memory', degraded: true, degradedCause: cause };
    }
    await memoryProjectStore.increment(day);
    return { allowed: true, used: used + 1, cap, resetsAt, store: 'memory', degraded: true, degradedCause: cause };
  }
}

/** خطأ يحمل وقت العودة، لتحويله في المسار إلى رسالة عربية مفهومة. */
export class ProjectCapacityError extends Error {
  readonly resetsAt: Date;
  readonly used: number;
  readonly cap: number;

  constructor(resetsAt: Date, used: number, cap: number) {
    super(`project_daily_capacity_exhausted: ${used}/${cap}, resets ${resetsAt.toISOString()}`);
    this.name = 'ProjectCapacityError';
    this.resetsAt = resetsAt;
    this.used = used;
    this.cap = cap;
  }
}

export function isProjectCapacityError(err: unknown): err is ProjectCapacityError {
  return err instanceof ProjectCapacityError;
}

/**
 * يجد خطأ نفاد سقف المشروع حتى لو غلّفه الـ orchestrator أو LangGraph في سبب
 * آخر. الرسالة نفسها تحمل الوقت، فنقرأه منها بدل أن نعيد حسابه.
 */
export function projectCapacityFromError(err: unknown, depth = 0): ProjectCapacityError | null {
  if (!err || depth > 5) return null;
  if (isProjectCapacityError(err)) return err;
  if (typeof err === 'string') {
    const m = err.match(/project_daily_capacity_exhausted: (\d+)\/(\d+), resets ([0-9T:.\-Z]+)/);
    if (m) return new ProjectCapacityError(new Date(m[3]), Number(m[1]), Number(m[2]));
    return null;
  }
  if (typeof err !== 'object') return null;
  const e = err as { message?: unknown; cause?: unknown };
  if (typeof e.message === 'string') {
    const found = projectCapacityFromError(e.message, depth + 1);
    if (found) return found;
  }
  return projectCapacityFromError(e.cause, depth + 1);
}

/** «الساعة ٢:٠٠ صباحاً» بتوقيت القاهرة — الوقت الذي يعود فيه سقفنا اليومي. */
export function resetLabelCairo(resetsAt: Date): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Africa/Cairo',
      hour: 'numeric',
      minute: '2-digit',
    }).format(resetsAt);
  } catch {
    return resetsAt.toISOString().slice(11, 16) + ' UTC';
  }
}

/** الرسالة التي يراها المستخدم عند نفاد سقف المشروع. */
export function projectCapacityMessage(resetsAt: Date): string {
  return `تم استهلاك سعة اليوم المجانية للمنصة، ولم يُخصم أي رصيد لهذه المحاولة. تعود الساعة ${resetLabelCairo(resetsAt)} بتوقيت القاهرة.`;
}

/**
 * وقت تصفير حصة المزوّد: منتصف ليل المحيط الهادئ، كما توثّقه Google للحصص
 * اليومية. يُحسب بالتكرار على الساعات حتى تصل الساعة المحلية إلى 00:00 بدل
 * حساب الإزاحة يدوياً (التوقيت الصيفي يجعل الإزاحة متغيّرة).
 */
export function nextProviderReset(now: Date = new Date()): Date {
  const probe = new Date(now.getTime());
  for (let i = 0; i < 26; i++) {
    probe.setTime(probe.getTime() + 60 * 60 * 1000);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(probe);
    if (parts.startsWith('00:00') || parts.startsWith('24:00')) {
      probe.setMinutes(0, 0, 0);
      return probe;
    }
  }
  return new Date(now.getTime() + 24 * 60 * 60 * 1000);
}

/** الرسالة عند رفض المزوّد بعد إعادة المحاولة الواحدة. */
export function providerCapacityMessage(now: Date = new Date()): string {
  return `تم استهلاك سعة اليوم عند مزوّد النموذج، ولم يُخصم أي رصيد لهذه المحاولة. تعود الساعة ${resetLabelCairo(nextProviderReset(now))} بتوقيت القاهرة.`;
}

/**
 * مخزن Firestore لعدّاد المشروع. مستند واحد لكل يوم تحت `llm_usage`، منفصل عن
 * مستندات المستخدمين (`<userId>_<day>`) باسم يبدأ بـ `project_`.
 */
async function firestoreStore(): Promise<ProjectUsageStore | null> {
  if (process.env.NODE_ENV !== 'production') return null;
  try {
    const { adminDb } = await import('@/src/lib/firebase-admin');
    if (!adminDb) return null;
    const collection = adminDb.collection('llm_usage');
    return {
      async read(day) {
        const doc = await collection.doc(`project_${day}`).get();
        const data = doc.exists ? (doc.data() as Record<string, unknown>) : {};
        const value = data?.requests;
        return typeof value === 'number' ? value : 0;
      },
      async increment(day) {
        const { FieldValue } = await import('firebase-admin/firestore');
        await collection.doc(`project_${day}`).set(
          { requests: FieldValue.increment(1), updatedAt: new Date().toISOString() },
          { merge: true },
        );
      },
    };
  } catch {
    return null;
  }
}

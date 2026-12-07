/**
 * إشارة صحّة العمال: الاسم والوقت، لا مجرد "الصحة جيدة".
 *
 * `/api/health` يقول `pdfWorker: not_deployed` منذ النشر، ومع ذلك الحالة
 * العامة `healthy`، فلا شيء يسجّل أن خدمة غائبة. الصفحات لا تشتكي لأن مسار
 * PDF له بديل JS، فيبقى الغياب صامتاً إلى الأبد. هذا الملف يحوّل ما يُقاس
 * أصلاً إلى سطر واحد قابل للعدّ، ويحفظ أول مرة ظهرت فيها كل خدمة غائبة حتى
 * يقول السطر "غائبة منذ 12 يوماً" لا "غائبة" فقط.
 *
 * لا خدمة جديدة ولا تكلفة: مصدره فحص الصحة القائم، ومخرجه سجل التطبيق.
 */
import { logger } from '@/src/lib/logger';

/** الخدمات التي تُقاس في /api/health وتشغّل ميزات مستخدم. */
export const WORKER_KEYS = ['pdfWorker', 'egyptCalc', 'llmJudge', 'embeddingsWorker'] as const;
export type WorkerKey = (typeof WORKER_KEYS)[number];

/** الحالات التي تعني "تعمل". ما عداها غياب أو تعطّل. */
const UP_STATES = new Set(['up', 'ok', 'configured', 'healthy']);

export interface WorkerState {
  state: string;
  /** أول مرة رُصدت فيها هذه الحالة بالمللي ثانية. */
  firstSeenMs: number;
}

export interface DownWorker {
  name: WorkerKey;
  state: string;
  daysDown: number;
}

export interface WorkerSummary {
  /** ما يُحفظ في وثيقة الصحة. */
  next: Record<string, WorkerState>;
  /** الغائب الآن، مرتباً بالاسم. */
  down: DownWorker[];
}

/**
 * يحسب الحالة الجديدة من فحص الصحة، ويحفظ وقت أول رصد لكل حالة.
 * دالة نقية: لا Firestore ولا سجل، فتُختبر مباشرة.
 */
export function summariseWorkers(
  checks: Record<string, string> | null | undefined,
  previous: Record<string, WorkerState> | null | undefined,
  nowMs: number,
): WorkerSummary {
  const next: Record<string, WorkerState> = {};
  const down: DownWorker[] = [];

  for (const name of WORKER_KEYS) {
    const raw = checks?.[name];
    if (typeof raw !== 'string' || raw.length === 0) continue;
    const state = raw;
    const prev = previous?.[name];
    // نفس الحالة: نحفظ وقت أول رصد. حالة مختلفة: الوقت يبدأ الآن.
    const firstSeenMs = prev && prev.state === state ? prev.firstSeenMs : nowMs;
    next[name] = { state, firstSeenMs };
    if (!UP_STATES.has(state.toLowerCase())) {
      down.push({
        name,
        state,
        daysDown: Math.max(0, Math.floor((nowMs - firstSeenMs) / 86_400_000)),
      });
    }
  }

  return { next, down };
}

/**
 * سطر واحد لكل فحص حين يكون هناك غائب. لا يرمي ولا يعطّل الفحص.
 * الحالة العامة تبقى كما قاستها /api/health؛ هذا سطر إضافي لا حكم جديد.
 */
export function logWorkerAvailability(down: DownWorker[]): void {
  if (down.length === 0) return;
  logger.warn({
    msg: 'workers_unavailable',
    count: down.length,
    workers: down.map((w) => `${w.name}:${w.state}:${w.daysDown}d`),
  });
}

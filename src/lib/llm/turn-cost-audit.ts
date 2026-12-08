/**
 * تدقيق يوم واحد من سجل `turn_costs`: مجاميع فقط.
 *
 * سبب وجود الملف: `turn-cost-rollup.ts` يجمع يوم UTC الحالي لكل نموذج من أجل
 * لوحة `/admin`، ولا يستطيع أحد غير مشرف منصة أن يقرأه. وتدقيق التكلفة يحتاج
 * قراءة يوم كامل ومقارنته بسطور `llm_call` في السجل، بلا حساب مشرف.
 *
 * القاعدة التي بُني عليها (شرط صاحب المنتج، 2026-12-08): لا معرّف مستخدم ولا
 * بريد ولا صفّ لكل مستخدم في أي مخرج. الوثيقة تُقرأ، ويُطرح منها كل ما يعرّف
 * صاحبها، فلا يخرج من هنا إلا عدد وتكلفة وتوزيع.
 *
 * وحدود اليوم UTC لأن `turn_costs` يخزّن `settledAt` نصّ ISO، ولأن عدّاد
 * المشروع يقصّ اليوم على UTC في مكان آخر؛ رقمان يقصّان اليوم بطريقتين لا يتفقان.
 */

/** حدّ أقصى لعدد الوثائق في القراءة الواحدة؛ بلوغه يُعلَن لا يُخفى. */
export const AUDIT_DOC_LIMIT = 20000;

/** العتبة الافتراضية لعدّ الدور المفتوح مهجوراً (نفس مهلة المغسلة). */
export const DEFAULT_OPEN_OLDER_THAN_MINUTES = 15;

/** صفّ مجمَّع واحد: عدد أدوار وتكلفتها، بلا صاحب. */
export interface AuditRow {
  key: string;
  turns: number;
  costUsd: number;
}

export interface DayAudit {
  /** 'ledger' = قرأنا `turn_costs`؛ 'unavailable' = تعذّر، ولا ندّعي رقماً. */
  source: 'ledger' | 'unavailable';
  /** اليوم كما طُلب، بصيغة YYYY-MM-DD وبتوقيت UTC. */
  day: string;
  since: string;
  until: string;
  turns: number;
  costUsd: number;
  /**
   * أدوار الفحص التي وُضعت جانباً: وثائق تحمل `probe: true`، أي أنها كُتبت على
   * حساب الاختبار المعلن. تُطرح من كل رقم ومن كل شرط، والفحص يقول عددها ولماذا.
   */
  probeTurns?: number;
  /**
   * الفجوة بين كتابة الدور وكتابة خصمه على أدوار هذا اليوم، بالملي ثانية.
   * هي العرض الذي يقرأه زر الإيقاف قبل أن يجد خصمه، فتُقاس وتُطبع بدل تقديرها.
   */
  chargeGap?: { turns: number; minMs: number; p50Ms: number; maxMs: number };
  byMode: AuditRow[];
  byOutcome: AuditRow[];
  /**
   * أدوار لم تُسوَّ: وثيقة ناتجها `open`، أو وثيقة بلا تاريخ تسوية.
   *
   * مهم لأن اللقطة تُكتب في بداية كل دور على المسارين، ومعها `settledAt`، فلا
   * تُعرف "مفتوحة" من غياب التاريخ بل من الناتج. ودور مفتوح يعني عملية قُتلت
   * قبل التسوية: تكلفته غير معروفة، وهي الفجوة التي يجب أن تُرى لا أن تُخفى.
   */
  openTurns: number;
  /**
   * منها ما تجاوز عمره العتبة، أي أن العميل قطعه ولم تُسوَّ بعده. هذا هو الشكل
   * الذي أثبته الإنتاج في 2026-12-08: عميل قطع الدفق بعد حدث `start` واحد،
   * فبقيت الوثيقة `open` وتكلفتها خارج المجموع. العدد يفرّق بين دور يعمل الآن
   * ودور هُجر، ويُعلَن ولا يُسوَّى من هنا: التسوية أو الاسترداد مسار مال.
   */
  staleOpenTurns: number;
  /** العتبة التي اعتُبر بعدها الدور المفتوح مهجوراً. */
  openOlderThanMinutes: number;
  /** سطور نداء بلا سعر معلن: عدد يُعلَن، لا يُخمَّن. */
  unpricedLines: number;
  /**
   * أدوار طُلب لها ردّ فلم يتحرّك شيء لأن المحفظة غائبة.
   *
   * ليست «رُدّ صفراً»: المحفظة يجب أن تكون موجودة، فغيابها خلل. يُعدّ هنا لأن
   * وثيقة الدور تحمله، فحص الاتساق يقرأه، فلا يبقى صامتاً في السجل التشغيلي.
   */
  refundAnomalies: number;
  /** منها ما كان سببه محفظة غائبة. */
  walletMissingAnomalies: number;
  /** ومنها ما كان سببه دوراً بلا تفصيل خصم مسجَّل. */
  chargeUnknownAnomalies: number;
  /** true حين بلغنا سقف القراءة، فالمجاميع حدّ أدنى لا مجموع كامل. */
  truncated: boolean;
  cause?: string;
}

/** أقل ما نحتاجه من الوثيقة. لا نقرأ `userId` أصلاً، فلا يمكن أن يتسرّب. */
export interface AuditDoc {
  /** معرّف الوثيقة = معرّف الدور. يُقرأ فقط ليتحقّق فحص الاتساق من دور واحد لكل معرّف. */
  id?: unknown;
  settledAt?: unknown;
  costUsd?: unknown;
  mode?: unknown;
  outcome?: unknown;
  unpricedLines?: unknown;
  refundAnomaly?: unknown;
  /** كُتب في الوثيقة عند الإنشاء: الدور على حساب الاختبار المعلن، لا مستخدم. */
  probe?: unknown;
  /** من كتابة وثيقة الدور إلى كتابة خصمه، بالمللي ثانية. */
  openToChargeMs?: unknown;
}

function bumpRow(map: Map<string, AuditRow>, key: string, costUsd: number): void {
  const row = map.get(key) ?? { key, turns: 0, costUsd: 0 };
  row.turns += 1;
  row.costUsd += costUsd;
  map.set(key, row);
}

function rounded(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * يجمع الوثائق في مجاميع اليوم. دالة نقية، فتُختبر بلا Firestore.
 * الوثيقة التي لا تاريخ تسوية لها تُعدّ مفتوحة ولا تُنسب إلى اليوم، والوثيقة
 * التي ناتجها `open` تُعدّ مفتوحة وتُنسب: اللقطة تحمل تاريخاً ولا تسوية.
 */
export function auditDay(
  docs: AuditDoc[],
  opts: {
    day: string;
    sinceMs: number;
    untilMs: number;
    truncated?: boolean;
    /** للساعة: يُمرَّر في الاختبار، ويُقرأ من الساعة في الإنتاج. */
    nowMs?: number;
    openOlderThanMinutes?: number;
  },
): DayAudit {
  const byMode = new Map<string, AuditRow>();
  const byOutcome = new Map<string, AuditRow>();
  let turns = 0;
  let costUsd = 0;
  let openTurns = 0;
  let staleOpenTurns = 0;
  let unpricedLines = 0;
  let refundAnomalies = 0;
  let walletMissingAnomalies = 0;
  let chargeUnknownAnomalies = 0;
  let probeTurns = 0;
  const gaps: number[] = [];
  const nowMs = opts.nowMs ?? Date.now();
  const openOlderThanMinutes = opts.openOlderThanMinutes ?? DEFAULT_OPEN_OLDER_THAN_MINUTES;
  const staleMs = openOlderThanMinutes * 60_000;

  for (const doc of docs) {
    // الفجوة تُقاس من أدوار الفحص أيضاً: هي توقيت لا حكم، ودور الفحص هو العينة
    // المضبوطة الوحيدة. تُقرأ قبل الاستثناء، ويبقى الاستثناء على الأرقام والشروط.
    const gap = Number(doc.openToChargeMs);
    if (Number.isFinite(gap) && gap >= 0) gaps.push(gap);
    if (doc.probe === true) {
      probeTurns += 1;
      continue;
    }
    const settled = typeof doc.settledAt === 'string' ? Date.parse(doc.settledAt) : NaN;
    if (!Number.isFinite(settled)) {
      openTurns += 1;
      continue;
    }
    if (settled < opts.sinceMs || settled >= opts.untilMs) continue;
    const cost = Number(doc.costUsd);
    const amount = Number.isFinite(cost) ? cost : 0;
    const mode = typeof doc.mode === 'string' && doc.mode ? doc.mode : 'unknown';
    const outcome = typeof doc.outcome === 'string' && doc.outcome ? doc.outcome : 'unknown';
    turns += 1;
    costUsd += amount;
    const unpriced = Number(doc.unpricedLines);
    if (Number.isFinite(unpriced)) unpricedLines += unpriced;
    if (typeof doc.refundAnomaly === 'string' && doc.refundAnomaly) {
      refundAnomalies += 1;
      if (doc.refundAnomaly === 'wallet_missing') walletMissingAnomalies += 1;
      else if (doc.refundAnomaly === 'charge_unknown') chargeUnknownAnomalies += 1;
    }
    if (outcome === 'open') {
      openTurns += 1;
      if (nowMs - settled >= staleMs) staleOpenTurns += 1;
    }
    bumpRow(byMode, mode, amount);
    bumpRow(byOutcome, outcome, amount);
  }

  const finish = (rows: AuditRow[]): AuditRow[] =>
    rows
      .map((row) => ({ ...row, costUsd: rounded(row.costUsd) }))
      .sort((a, b) => b.costUsd - a.costUsd || a.key.localeCompare(b.key));

  return {
    source: 'ledger',
    day: opts.day,
    since: new Date(opts.sinceMs).toISOString(),
    until: new Date(opts.untilMs).toISOString(),
    turns,
    costUsd: rounded(costUsd),
    byMode: finish([...byMode.values()]),
    byOutcome: finish([...byOutcome.values()]),
    openTurns,
    staleOpenTurns,
    openOlderThanMinutes,
    unpricedLines,
    refundAnomalies,
    walletMissingAnomalies,
    chargeUnknownAnomalies,
    probeTurns,
    ...(gaps.length
      ? {
          chargeGap: (() => {
            const sorted = [...gaps].sort((a, b) => a - b);
            return {
              turns: sorted.length,
              minMs: sorted[0],
              p50Ms: sorted[Math.floor(sorted.length / 2)],
              maxMs: sorted[sorted.length - 1],
            };
          })(),
        }
      : {}),
    truncated: Boolean(opts.truncated),
  };
}

/** بداية يوم UTC لصيغة YYYY-MM-DD، أو null إن كانت الصيغة غير صالحة. */
export function dayWindowUtc(day: string): { sinceMs: number; untilMs: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const sinceMs = Date.parse(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(sinceMs)) return null;
  // التاريخ المستحيل (2026-02-30) يُرفض: لا نُدقّق يوماً لم يوجد.
  if (new Date(sinceMs).toISOString().slice(0, 10) !== day) return null;
  return { sinceMs, untilMs: sinceMs + 86_400_000 };
}

/** اليوم الحالي بتوقيت UTC بصيغة YYYY-MM-DD. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export type AuditReader = (sinceIso: string, untilIso: string, limit: number) => Promise<AuditDoc[]>;

async function firestoreReader(sinceIso: string, untilIso: string, limit: number): Promise<AuditDoc[]> {
  const { adminDb } = await import('@/src/lib/firebase-admin');
  const snap = await adminDb
    .collection('turn_costs')
    .where('settledAt', '>=', sinceIso)
    .where('settledAt', '<', untilIso)
    .orderBy('settledAt', 'desc')
    .limit(limit)
    .get();
  return snap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    return {
      id: d.id,
      settledAt: data.settledAt,
      costUsd: data.costUsd,
      mode: data.mode,
      outcome: data.outcome,
      unpricedLines: data.unpricedLines,
      refundAnomaly: data.refundAnomaly,
      // بلا هذا السطر يُقرأ الدور بلا علامة، فيُحسب دور فحص على أنه مستخدم
      // حقيقي — وهو ما حدث فعلاً على الإنتاج في 2026-12-08.
      probe: data.probe,
      openToChargeMs: data.openToChargeMs,
    };
  });
}

/** وثائق يوم واحد كما هي، مع نافذته. تفصل القراءة عن الجمع كي يفحص الاتساق
 * الوثائق نفسها (معرّف وناتج لكل دور) لا المجاميع وحدها. */
export interface DayDocsRead {
  day: string;
  sinceMs: number;
  untilMs: number;
  docs: AuditDoc[];
  truncated: boolean;
}

/** يقرأ وثائق يوم واحد. يوم غير صالح يرمي: لا نُدوّر يوماً إلى يوم آخر. */
export async function readDayDocs(
  opts: { day?: string; now?: Date; reader?: AuditReader; limit?: number } = {},
): Promise<DayDocsRead> {
  const day = opts.day ?? todayUtc(opts.now ?? new Date());
  const window = dayWindowUtc(day);
  if (!window) throw new Error(`invalid day: ${day}`);
  const limit = Math.min(opts.limit ?? AUDIT_DOC_LIMIT, AUDIT_DOC_LIMIT);
  const reader = opts.reader ?? firestoreReader;
  const docs = await reader(
    new Date(window.sinceMs).toISOString(),
    new Date(window.untilMs).toISOString(),
    limit,
  );
  return { day, ...window, docs, truncated: docs.length >= limit };
}

/** يقرأ يوماً ويجمعه. تعذّر القراءة يُعلَن، ولا يُستبدل برقم من الذاكرة. */
export async function readDayAudit(opts: {
  day?: string;
  now?: Date;
  reader?: AuditReader;
  limit?: number;
} = {}): Promise<DayAudit> {
  const day = opts.day ?? todayUtc(opts.now ?? new Date());
  const window = dayWindowUtc(day);
  if (!window) throw new Error(`invalid day: ${day}`);
  try {
    const read = await readDayDocs({ ...opts, day });
    return auditDay(read.docs, {
      day,
      sinceMs: read.sinceMs,
      untilMs: read.untilMs,
      truncated: read.truncated,
    });
  } catch (e) {
    return {
      source: 'unavailable',
      day,
      since: new Date(window.sinceMs).toISOString(),
      until: new Date(window.untilMs).toISOString(),
      turns: 0,
      costUsd: 0,
      byMode: [],
      byOutcome: [],
      openTurns: 0,
      staleOpenTurns: 0,
      openOlderThanMinutes: DEFAULT_OPEN_OLDER_THAN_MINUTES,
      unpricedLines: 0,
      refundAnomalies: 0,
      walletMissingAnomalies: 0,
      chargeUnknownAnomalies: 0,
      truncated: false,
      cause: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
    };
  }
}

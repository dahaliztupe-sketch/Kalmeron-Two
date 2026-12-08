/**
 * هل يمكن الوثوق بتدقيق يوم من سجل التكلفة؟ ثلاثة شروط، ولكل شرط رقم.
 *
 * سبب وجود الملف: قارنّا السجل بسطور `llm_call` في السجل التشغيلي، ثم قرّر
 * صاحب المنتج (2026-12-08) أن السجل التشغيلي ليس مرجعاً ندفع مقابله: الاحتفاظ
 * الطويل خطة مدفوعة. فالبديل فحص داخلي نملكه على بيانات نملكها، وهو أقوى من
 * المقارنة لأنه لا يحتاج شيئاً خارج السجل:
 *
 *  1. أجزاء اليوم تساوي كلّه: مجموع الأدوار في كل تقسيم = عدد الأدوار، ومجموع
 *     التكلفة في كل تقسيم = تكلفة اليوم، والقراءة لم تُقتطع.
 *  2. لكل دور ناتج واحد: وثيقة واحدة لكل معرّف دور، وناتجها واحد من
 *     `open | kept | refunded | abandoned`، ولا ناتج مجهول ولا معرّف مكرّر.
 *  3. لا دور يبقى مفتوحاً بعد مهلة المغسلة: الدور المفتوح الأقدم من المهلة يعني
 *     عملية قُتلت ولم تُسوَّ، وتكلفتها خارج المجموع.
 *
 * اليوم الذي تتحقّق فيه الشروط الثلاثة يُقال عنه موثوق؛ والذي لا يتحقّق يُقال
 * أيّ شرط سقط وبأي أرقام، بلا استنتاج ولا تلميع.
 */
import { STALE_TURN_TIMEOUT_MINUTES } from '@/src/lib/chat/turn-sweeper';
import {
  auditDay,
  dayWindowUtc,
  readDayDocs,
  todayUtc,
  type AuditDoc,
  type AuditReader,
  type AuditRow,
  type DayAudit,
} from '@/src/lib/llm/turn-cost-audit';

/** النواتج النهائية المسموحة. `open` ليس نهائياً ويحكمه الشرط الثالث. */
export const TERMINAL_OUTCOMES = ['kept', 'refunded', 'abandoned'] as const;
export const OPEN_OUTCOME = 'open';
const KNOWN_OUTCOMES = new Set<string>([...TERMINAL_OUTCOMES, OPEN_OUTCOME]);

/** فرق أصغر من هذا بين مجموع الأجزاء والكل تقريب عائم، لا خطأ. */
const COST_EPSILON = 1e-6;

export type ConsistencyCheckName =
  | 'parts-sum-to-whole'
  | 'one-outcome-per-turn'
  | 'no-turn-open-past-timeout'
  | 'no-refund-that-moved-nothing'
  | 'no-refund-against-unknown-charge';

export interface ConsistencyCheck {
  name: ConsistencyCheckName;
  ok: boolean;
  /** جملة واحدة بالإنجليزية: ما قيس، وما الذي سقط حين سقط. */
  detail: string;
  /** الأرقام التي بُني عليها الحكم، لتُقرأ بدل أن تُصدَّق. */
  numbers: Record<string, number | boolean | string>;
}

/**
 * القاعدة المكتوبة التي يُستثنى بها دور الفحص. تُطبع في نتيجة الفحص نفسها مع
 * العدد، فليست تصفية صامتة: الدور باقٍ في السجل، والفحص يقول إنه لم يُحسب.
 */
export const PROBE_SET_ASIDE_RULE =
  'turns carrying probe: true, written on the declared QA account (QA_TEST_UID), are set aside from every number and every condition; a turn without that flag that looks like a probe still fails the check';

export interface DayConsistency {
  day: string;
  source: DayAudit['source'];
  /** true فقط حين نجحت الشروط الثلاثة وقُرئ السجل فعلاً. */
  trustworthy: boolean;
  /** أسماء الشروط التي سقطت، بالترتيب. فارغة حين يكون اليوم موثوقاً. */
  failed: ConsistencyCheckName[];
  checks: ConsistencyCheck[];
  /** سبب تعذّر القراءة، حين تعذّرت. */
  cause?: string;
  /**
   * ما وُضع جانباً قبل الفحص، ولماذا. يُطبع دائماً حين يوجد، فلا يكون استثناءً
   * صامتاً: الدور يبقى في السجل، والفحص يقول إنه لم يُحسب.
   */
  setAside?: { probeTurns: number; rule: string };
  /** الفجوة المقيسة بين كتابة الدور وكتابة خصمه، حين قِيست. */
  chargeGap?: { turns: number; minMs: number; p50Ms: number; maxMs: number };
}

function sumTurns(rows: AuditRow[]): number {
  return rows.reduce((n, row) => n + row.turns, 0);
}

function sumCost(rows: AuditRow[]): number {
  return rows.reduce((n, row) => n + row.costUsd, 0);
}

function partsSumToWhole(audit: DayAudit): ConsistencyCheck {
  const byModeTurns = sumTurns(audit.byMode);
  const byOutcomeTurns = sumTurns(audit.byOutcome);
  const byModeCost = sumCost(audit.byMode);
  const byOutcomeCost = sumCost(audit.byOutcome);
  const turnsOk = byModeTurns === audit.turns && byOutcomeTurns === audit.turns;
  // كل صفّ مجمَّع يُقرَّب إلى ست خانات، فمجموع الصفوف قد يختلف عن الكل بأقل من
  // نصف خانة لكل صفّ. الحدّ يتّسع مع عدد الصفوف، فلا يمرّر خطأً حقيقياً ولا
  // يُسقط يوماً سليماً بسبب التقريب.
  const modeTolerance = COST_EPSILON * Math.max(1, audit.byMode.length);
  const outcomeTolerance = COST_EPSILON * Math.max(1, audit.byOutcome.length);
  const costOk =
    Math.abs(byModeCost - audit.costUsd) <= modeTolerance &&
    Math.abs(byOutcomeCost - audit.costUsd) <= outcomeTolerance;
  const ok = turnsOk && costOk && !audit.truncated;
  const broken: string[] = [];
  if (byModeTurns !== audit.turns) broken.push(`modes sum to ${byModeTurns} of ${audit.turns} turns`);
  if (byOutcomeTurns !== audit.turns)
    broken.push(`outcomes sum to ${byOutcomeTurns} of ${audit.turns} turns`);
  if (!costOk) broken.push(`cost ${audit.costUsd} vs modes ${byModeCost} / outcomes ${byOutcomeCost}`);
  if (audit.truncated) broken.push('the read hit its document limit, so the totals are a floor');
  return {
    name: 'parts-sum-to-whole',
    ok,
    detail: ok
      ? `${audit.turns} turns: modes and outcomes both sum to ${audit.turns}, cost ${audit.costUsd} matches both`
      : broken.join('; '),
    numbers: {
      turns: audit.turns,
      byModeTurns,
      byOutcomeTurns,
      costUsd: audit.costUsd,
      byModeCostUsd: byModeCost,
      byOutcomeCostUsd: byOutcomeCost,
      truncated: audit.truncated,
    },
  };
}

function oneOutcomePerTurn(docs: AuditDoc[]): ConsistencyCheck {
  const seen = new Set<string>();
  let unlabelled = 0;
  let duplicateIds = 0;
  let missingIds = 0;
  for (const doc of docs) {
    const id = typeof doc.id === 'string' && doc.id ? doc.id : '';
    if (!id) missingIds += 1;
    else if (seen.has(id)) duplicateIds += 1;
    else seen.add(id);
    const outcome = typeof doc.outcome === 'string' ? doc.outcome : '';
    if (!KNOWN_OUTCOMES.has(outcome)) unlabelled += 1;
  }
  const ok = unlabelled === 0 && duplicateIds === 0 && missingIds === 0;
  const broken: string[] = [];
  if (unlabelled) broken.push(`${unlabelled} turn(s) carry no known outcome`);
  if (duplicateIds) broken.push(`${duplicateIds} turn id(s) appear more than once`);
  if (missingIds) broken.push(`${missingIds} document(s) have no id`);
  return {
    name: 'one-outcome-per-turn',
    ok,
    detail: ok
      ? `${docs.length} turn(s), each with one id and one outcome`
      : broken.join('; '),
    numbers: { documents: docs.length, unlabelled, duplicateIds, missingIds },
  };
}

function noTurnOpenPastTimeout(audit: DayAudit, timeoutMinutes: number): ConsistencyCheck {
  const thresholdMatches = audit.openOlderThanMinutes === timeoutMinutes;
  const ok = audit.staleOpenTurns === 0 && thresholdMatches;
  const broken: string[] = [];
  if (audit.staleOpenTurns)
    broken.push(`${audit.staleOpenTurns} open turn(s) older than ${timeoutMinutes} minutes`);
  if (!thresholdMatches)
    broken.push(
      `the audit counted stale turns at ${audit.openOlderThanMinutes} minutes, the sweeper times out at ${timeoutMinutes}`,
    );
  return {
    name: 'no-turn-open-past-timeout',
    ok,
    detail: ok
      ? `0 open turns older than ${timeoutMinutes} minutes (${audit.openTurns} open now)`
      : broken.join('; '),
    numbers: {
      openTurns: audit.openTurns,
      staleOpenTurns: audit.staleOpenTurns,
      openOlderThanMinutes: audit.openOlderThanMinutes,
      sweeperTimeoutMinutes: timeoutMinutes,
    },
  };
}

/**
 * ردّ طُلب فلم يتحرّك شيء لأن المحفظة غائبة: ليس صفراً عادياً بل خلل.
 *
 * قرار صاحب المنتج (2026-12-08 22:04): محفظة يجب أن توجد ولم توجد تُسجَّل
 * بذاتها، ويفحصها تدقيق اليوم. الوثيقة تحمل `refundAnomaly`، وهذا الشرط يعدّها.
 */
function noRefundThatMovedNothing(audit: DayAudit): ConsistencyCheck {
  const ok = audit.walletMissingAnomalies === 0;
  return {
    name: 'no-refund-that-moved-nothing',
    ok,
    detail: ok
      ? 'no turn recorded a refund against a missing wallet'
      : `${audit.walletMissingAnomalies} turn(s) asked for a refund with no wallet document`,
    numbers: { walletMissingAnomalies: audit.walletMissingAnomalies },
  };
}

/**
 * An anomaly the probe rule cannot account for, said out loud.
 *
 * Probe marking started on 2026-12-08 and only applies to turns written after
 * it. So an anomaly on a turn with no flag has two possible stories: a real
 * user's turn, or a probe turn from before the rule existed. The check does not
 * choose between them and does not excuse either: it names both possibilities
 * so a later reader knows the red is real and knows what would explain it.
 */
function unmarkedAnomalyNote(audit: DayAudit): string {
  const probes = audit.probeTurns ?? 0;
  if (probes > 0) {
    return ' None of them carry the probe flag, so they are either a real user or a probe turn written before probe marking existed; the check does not treat that as a pass.';
  }
  return ' No turn in this day carries the probe flag at all, which is what a day settled before probe marking looks like; that is a possibility, not an excuse, and the condition stays failed.';
}

/**
 * دور مسجَّل بلا تفصيل خصم: «لا شيء خُصم» ادّعاء لا دليل عليه.
 *
 * قرار صاحب المنتج (2026-12-08 22:13): الغياب يُقرأ جهلاً لا صفراً، وله شرطه.
 */
function noRefundAgainstUnknownCharge(audit: DayAudit): ConsistencyCheck {
  const ok = audit.chargeUnknownAnomalies === 0;
  return {
    name: 'no-refund-against-unknown-charge',
    ok,
    detail: ok
      ? 'no turn settled a refund without a recorded charge breakdown'
      : `${audit.chargeUnknownAnomalies} turn(s) had no recorded charge breakdown.${unmarkedAnomalyNote(audit)}`,
    numbers: {
      chargeUnknownAnomalies: audit.chargeUnknownAnomalies,
      probeTurns: audit.probeTurns ?? 0,
    },
  };
}

/** الفحص نفسه: دالة نقية، تُختبر بلا Firestore. */
export function checkDayConsistency(
  audit: DayAudit,
  docs: AuditDoc[],
  opts: { timeoutMinutes?: number } = {},
): DayConsistency {
  const timeoutMinutes = opts.timeoutMinutes ?? STALE_TURN_TIMEOUT_MINUTES;
  if (audit.source !== 'ledger') {
    const check: ConsistencyCheck = {
      name: 'parts-sum-to-whole',
      ok: false,
      detail: `the ledger could not be read: ${audit.cause ?? 'unknown cause'}`,
      numbers: { turns: audit.turns, source: audit.source },
    };
    return {
      day: audit.day,
      source: audit.source,
      trustworthy: false,
      failed: [check.name],
      checks: [check],
      ...(audit.cause ? { cause: audit.cause } : {}),
    };
  }
  const checks = [
    partsSumToWhole(audit),
    oneOutcomePerTurn(docs),
    noTurnOpenPastTimeout(audit, timeoutMinutes),
    noRefundThatMovedNothing(audit),
    noRefundAgainstUnknownCharge(audit),
  ];
  const failed = checks.filter((c) => !c.ok).map((c) => c.name);
  const probeTurns = audit.probeTurns ?? 0;
  return {
    day: audit.day,
    source: audit.source,
    trustworthy: failed.length === 0,
    failed,
    checks,
    ...(probeTurns > 0 ? { setAside: { probeTurns, rule: PROBE_SET_ASIDE_RULE } } : {}),
    ...(audit.chargeGap ? { chargeGap: audit.chargeGap } : {}),
  };
}

/** يقرأ يوماً ويفحصه. تعذّر القراءة يُعلَن كيوم غير موثوق، لا كيوم نظيف. */
export async function readDayConsistency(
  opts: { day?: string; now?: Date; reader?: AuditReader; limit?: number } = {},
): Promise<DayConsistency> {
  const day = opts.day ?? todayUtc(opts.now ?? new Date());
  const window = dayWindowUtc(day);
  if (!window) throw new Error(`invalid day: ${day}`);
  try {
    const read = await readDayDocs({ ...opts, day });
    const audit = auditDay(read.docs, {
      day,
      sinceMs: read.sinceMs,
      untilMs: read.untilMs,
      truncated: read.truncated,
      openOlderThanMinutes: STALE_TURN_TIMEOUT_MINUTES,
      nowMs: (opts.now ?? new Date()).getTime(),
    });
    return checkDayConsistency(audit, read.docs);
  } catch (e) {
    const cause = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    return {
      day,
      source: 'unavailable',
      trustworthy: false,
      failed: ['parts-sum-to-whole'],
      checks: [
        {
          name: 'parts-sum-to-whole',
          ok: false,
          detail: `the ledger could not be read: ${cause}`,
          numbers: { turns: 0, source: 'unavailable' },
        },
      ],
      cause,
    };
  }
}

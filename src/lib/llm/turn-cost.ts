/**
 * سجل تكلفة الدور — وثيقة واحدة في Firestore لكل دور، تُكتب على الخادم عند
 * التسوية.
 *
 * سبب وجود الملف: تكلفة الدور كانت تُجمع من سطور `llm_call` في سجل التشغيل،
 * والسجل ليس مصدر بيانات: لا يُقرأ برقم، ولا يبقى، ولا يستطيع أن يجيب مستخدماً
 * سأل "كم كلّف هذا الدور؟". كل نداء نموذج يبلّغ عن تكلفته هنا أيضاً، فيُجمع
 * المجموع داخل العملية نفسها ويُكتب مرة واحدة في الوثيقة `turn_costs/{turnId}`.
 *
 * القواعد:
 *  - التكلفة رقم المزوّد فقط. النداء الذي لا رموز له يُعدّ في `unpricedLines`
 *    ولا يُقدَّر بالحروف.
 *  - التسوية تحدث مرة واحدة. أول نتيجة (kept أو refunded) هي التي تبقى، وأي
 *    نداء لاحق يحدّث المجاميع فقط.
 *  - النداء المتأخر (اقتراحات المتابعة، استخراج الذاكرة) يُعاد كتابته بالمجموع
 *    الكامل بعد التسوية، لأن الكتابة مطلقة لا تراكمية.
 *  - السطر الذي لا نعرف إلى أي دور ينتسب لا يُنسب إلى دور خطأ: يُعدّ في
 *    `unattributedLines` حتى يظهر النقص بدل أن يختفي.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { logger } from '@/src/lib/logger';

/**
 * 'abandoned' = انتهى الطلب قبل أن يصل `onFinish`: العميل قطع الدفق. الخصم
 * يبقى (نفس حكم المسار)، لكن الوثيقة تقول إن التكلفة غير معروفة، لأن المزوّد
 * لا يبلّغ عن رموز دفق لم يكتمل. بلا هذه القيمة كان الدفق المقطوع والمكتمل
 * يبدوان شيئاً واحداً في السجل.
 */
export type TurnOutcome = 'open' | 'kept' | 'refunded' | 'abandoned';

export interface TurnCostLine {
  agent: string;
  userId?: string;
  model?: string;
  costUsd?: number;
  costSource?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface TurnCostDoc {
  turnId: string;
  userId: string;
  planId?: string;
  mode?: string;
  outcome: TurnOutcome;
  refundReason?: string;
  costUsd: number;
  /** الدور على حساب الاختبار المعلن: يُنسخ إلى الوثيقة ليستثنيه فحص الاتساق. */
  probe?: boolean;
  /**
   * من كتابة وثيقة الدور إلى كتابة خصمه، بالمللي ثانية. هذا هو العرض الذي
   * يقرأه زر الإيقاف قبل أن يجد خصمه، فقياسه هو ما يقرّر إن كان يمكن تقصيره.
   */
  openToChargeMs?: number;
  lines: number;
  pricedLines: number;
  unpricedLines: number;
  unattributedLines: number;
  modelMix: Record<string, number>;
  agents: Record<string, number>;
  inputTokens: number;
  outputTokens: number;
  startedAt: string;
  settledAt: string;
  durationMs: number;
  schemaVersion: number;
}

export const TURN_COST_SCHEMA_VERSION = 1;

interface Acc {
  turnId: string;
  userId: string;
  planId?: string;
  mode?: string;
  probe?: boolean;
  openToChargeMs?: number;
  startedAtMs: number;
  costUsd: number;
  lines: number;
  pricedLines: number;
  unpricedLines: number;
  unattributedLines: number;
  inputTokens: number;
  outputTokens: number;
  modelMix: Record<string, number>;
  agents: Record<string, number>;
  outcome: TurnOutcome;
  refundReason?: string;
  /** خلل في الردّ نفسه (محفظة غائبة)، يُكتب في الوثيقة ليقرأه تدقيق اليوم. */
  refundAnomaly?: string;
  settledAtMs?: number;
  writes: number;
  rewriteTimer?: ReturnType<typeof setTimeout>;
}

/** أدوار مفتوحة في هذه العملية، بمفتاح معرّف الدور. */
const ACTIVE = new Map<string, Acc>();
/** سياق الدور: يُمرَّر عبر النداءات المتسلسلة بلا تمرير معاملات. */
const turnContext = new AsyncLocalStorage<string>();

/** سقف عدد الأدوار المفتوحة في الذاكرة؛ الأقدم يُسقط أولاً. */
const MAX_ACTIVE = 200;
/** بعد التسوية يبقى الدور في الذاكرة هذا القدر لالتقاط النداء المتأخر. */
const KEEP_AFTER_SETTLE_MS = 5 * 60_000;
/** كتابات إضافية كحد أقصى بعد التسوية (لكل نداء متأخر). */
const MAX_REWRITES = 3;
const REWRITE_DELAY_MS = 1_500;
const MAX_MAP_KEYS = 16;

export type TurnCostWriter = (doc: TurnCostDoc) => Promise<void>;

async function firestoreWriter(doc: TurnCostDoc): Promise<void> {
  const { adminDb } = await import('@/src/lib/firebase-admin');
  await adminDb.collection('turn_costs').doc(doc.turnId).set(doc, { merge: true });
}

let write: TurnCostWriter = firestoreWriter;

/** للاختبارات: استبدال الكاتب أو إرجاعه إلى Firestore. */
export function setTurnCostWriter(writer: TurnCostWriter | null): void {
  write = writer ?? firestoreWriter;
}

function sweep(now: number): void {
  for (const [id, acc] of ACTIVE) {
    const ended = acc.settledAtMs ?? acc.startedAtMs;
    if (now - ended > KEEP_AFTER_SETTLE_MS) {
      if (acc.rewriteTimer) clearTimeout(acc.rewriteTimer);
      ACTIVE.delete(id);
    }
  }
  if (ACTIVE.size <= MAX_ACTIVE) return;
  const oldest = [...ACTIVE.entries()]
    .sort((a, b) => (a[1].settledAtMs ?? a[1].startedAtMs) - (b[1].settledAtMs ?? b[1].startedAtMs))
    .slice(0, ACTIVE.size - MAX_ACTIVE);
  for (const [id, acc] of oldest) {
    if (acc.rewriteTimer) clearTimeout(acc.rewriteTimer);
    ACTIVE.delete(id);
  }
}

/**
 * يفتح سجلاً للدور ويجعله السياق الحالي، فيُحسب كل نداء نموذج يليه في هذا
 * الطلب. يُستدعى مرة واحدة في بداية المسار، قبل أول نداء نموذج.
 */
export function startTurnCost(args: {
  turnId: string;
  userId: string;
  planId?: string;
  mode?: string;
  /** الدور على حساب الاختبار المعلن: يُثبَّت على وثيقة التكلفة نفسها. */
  probe?: boolean;
  /** الفجوة بين كتابة الدور وكتابة خصمه، كما قاسها المسار نفسه. */
  openToChargeMs?: number;
}): void {
  const now = Date.now();
  sweep(now);
  const acc: Acc = {
    turnId: args.turnId,
    userId: args.userId,
    planId: args.planId,
    mode: args.mode,
    ...(args.probe ? { probe: true } : {}),
    ...(typeof args.openToChargeMs === 'number' ? { openToChargeMs: args.openToChargeMs } : {}),
    startedAtMs: now,
    costUsd: 0,
    lines: 0,
    pricedLines: 0,
    unpricedLines: 0,
    unattributedLines: 0,
    inputTokens: 0,
    outputTokens: 0,
    modelMix: {},
    agents: {},
    outcome: 'open',
    writes: 0,
  };
  ACTIVE.set(args.turnId, acc);
  // السياق يُثبَّت للطلب الحالي وما يتفرّع عنه (بما فيه دفق الرد).
  turnContext.enterWith(args.turnId);
}

/** تشغيل دالة داخل سياق دور محدد (للمسارات التي لا تستطيع الاعتماد على enterWith). */
export function runWithTurnCost<T>(turnId: string, fn: () => T): T {
  return turnContext.run(turnId, fn);
}

function bump(map: Record<string, number>, key: string): void {
  if (!key) return;
  if (map[key] !== undefined) {
    map[key] += 1;
    return;
  }
  if (Object.keys(map).length >= MAX_MAP_KEYS) {
    map.__other = (map.__other ?? 0) + 1;
    return;
  }
  map[key] = 1;
}

/**
 * يسجّل سطر نداء نموذج واحد على الدور الحالي. لا يفعل شيئاً حين لا يكون هناك
 * دور مفتوح: النداءات خارج مسار المحادثة (مهام مجدولة، اختبارات) لا تُنسب.
 */
export function recordTurnCostLine(line: TurnCostLine): void {
  const turnId = turnContext.getStore();
  let acc = turnId ? ACTIVE.get(turnId) : undefined;
  if (!acc && line.userId) {
    // لا سياق: ننسب فقط إن كان للمستخدم دور واحد مفتوح. لو كان له أكثر من دور
    // واحد فالنسبة تخمين، والسطر يُعدّ غير منسوب بدل أن يُضاف إلى دور خطأ.
    const open = [...ACTIVE.values()].filter((a) => a.userId === line.userId && !a.settledAtMs);
    if (open.length === 1) {
      acc = open[0];
    } else if (open.length > 1) {
      for (const a of open) a.unattributedLines += 1;
      return;
    }
  }
  if (!acc) return;
  acc.lines += 1;
  if (typeof line.costUsd === 'number' && Number.isFinite(line.costUsd)) {
    acc.costUsd += line.costUsd;
    acc.pricedLines += 1;
  } else {
    acc.unpricedLines += 1;
  }
  if (typeof line.inputTokens === 'number' && Number.isFinite(line.inputTokens)) {
    acc.inputTokens += line.inputTokens;
  }
  if (typeof line.outputTokens === 'number' && Number.isFinite(line.outputTokens)) {
    acc.outputTokens += line.outputTokens;
  }
  bump(acc.modelMix, line.model || 'unspecified');
  bump(acc.agents, line.agent || 'unspecified');

  // نداء جاء بعد التسوية (اقتراحات، استخراج ذاكرة): يُحدَّث المجموع الكامل.
  if (acc.settledAtMs && acc.writes < MAX_REWRITES && !acc.rewriteTimer) {
    acc.rewriteTimer = setTimeout(() => {
      acc.rewriteTimer = undefined;
      void flush(acc, true);
    }, REWRITE_DELAY_MS);
    if (typeof acc.rewriteTimer === 'object' && 'unref' in acc.rewriteTimer) {
      acc.rewriteTimer.unref();
    }
  }
}

function toDoc(acc: Acc): TurnCostDoc {
  const settledAtMs = acc.settledAtMs ?? Date.now();
  return {
    turnId: acc.turnId,
    userId: acc.userId,
    ...(acc.planId ? { planId: acc.planId } : {}),
    ...(acc.mode ? { mode: acc.mode } : {}),
    outcome: acc.outcome,
    ...(acc.refundReason ? { refundReason: acc.refundReason } : {}),
    ...(acc.refundAnomaly ? { refundAnomaly: acc.refundAnomaly } : {}),
    costUsd: Math.round(acc.costUsd * 1_000_000) / 1_000_000,
    ...(acc.probe ? { probe: true } : {}),
    ...(typeof acc.openToChargeMs === 'number' ? { openToChargeMs: acc.openToChargeMs } : {}),
    lines: acc.lines,
    pricedLines: acc.pricedLines,
    unpricedLines: acc.unpricedLines,
    unattributedLines: acc.unattributedLines,
    modelMix: { ...acc.modelMix },
    agents: { ...acc.agents },
    inputTokens: acc.inputTokens,
    outputTokens: acc.outputTokens,
    startedAt: new Date(acc.startedAtMs).toISOString(),
    settledAt: new Date(settledAtMs).toISOString(),
    durationMs: settledAtMs - acc.startedAtMs,
    schemaVersion: TURN_COST_SCHEMA_VERSION,
  };
}

async function flush(acc: Acc, isRewrite: boolean): Promise<void> {
  acc.writes += 1;
  const doc = toDoc(acc);
  try {
    await write(doc);
  } catch (e) {
    // فشل الكتابة لا يكسر الدور: يُسجَّل برقم الدور ليُقرأ لاحقاً ويُعاد بناؤه
    // من سطور `llm_call` إن لزم.
    logger.warn({
      msg: 'turn_cost_write_failed',
      turnId: acc.turnId,
      userId: acc.userId,
      rewrite: isRewrite,
      err: e instanceof Error ? e.message : String(e),
    });
  }
}

/**
 * يكتب الوثيقة الآن بلا تسوية: الناتج يبقى `open` ويبقى الدور قابلاً للتسوية.
 *
 * سبب وجودها: مسار يُكتب فيه السجل قبل أن يعرف تكلفته (الدفق: التكلفة تصل من
 * المزوّد في `onFinish`). لو استُخدمت `settleTurnCost` لكتابة تلك اللقطة الأولى
 * لتجمّد الناتج على `open` إلى الأبد، لأن التسوية لا تغيّر ناتجاً سبق تثبيته.
 * اللقطة تجعل الدفق المقطوع يترك أثراً "حدث دور ولم تُعرف تكلفته" بدل أن يختفي،
 * وتترك التسوية الحقيقية بعدها تعمل.
 */
export async function snapshotTurnCost(turnId: string): Promise<void> {
  const acc = ACTIVE.get(turnId);
  if (!acc) return;
  await flush(acc, false);
}

/**
 * تسوية الدور: يُثبَّت الناتج (مرة واحدة) وتُكتب الوثيقة بمجاميعها.
 * نداء ثانٍ بناتج مختلف لا يغيّر الناتج، لكنه يكتب المجاميع الأحدث.
 */
export async function settleTurnCost(
  turnId: string,
  result: {
    outcome: TurnOutcome;
    refundReason?: string;
    planId?: string;
    mode?: string;
    /** خلل الردّ (محفظة غائبة) يُثبَّت على الوثيقة كما يُثبَّت الناتج. */
    refundAnomaly?: string;
  },
): Promise<void> {
  const acc = ACTIVE.get(turnId);
  if (!acc) return;
  if (!acc.settledAtMs) {
    acc.outcome = result.outcome;
    acc.refundReason = result.refundReason;
    if (result.refundAnomaly) acc.refundAnomaly = result.refundAnomaly;
    acc.settledAtMs = Date.now();
    if (result.planId) acc.planId = result.planId;
    if (result.mode) acc.mode = result.mode;
  }
  if (acc.rewriteTimer) {
    clearTimeout(acc.rewriteTimer);
    acc.rewriteTimer = undefined;
  }
  await flush(acc, false);
}

/**
 * يثبّت ناتج دور في `turn_costs` حين تُعرف التسوية من خارج العملية التي فتحته:
 * زر الإيقاف يردّ المحفظة من طلب آخر، والمغسلة تُغلق دوراً مهجوراً بعد مهلة.
 *
 * لولا هذه الدالة يبقى الناتج `open` إلى الأبد في السجل، فيُحسب الدور في تدقيق
 * اليوم دوراً مفتوحاً ومهجوراً مع أن حالته في `chat_turns` محسومة، وتكلفته
 * تُنسب إلى صفّ `open` بدل صفّه الصحيح. أثبت الإنتاج ذلك في 2026-12-08.
 *
 * لا تمسّ `costUsd`: الإغلاق لا يزيد خصماً ولا ينقصه. وتاريخ التسوية القائم
 * يُحفظ كما هو إن وُجد، فلا ينتقل الدور من يوم إلى آخر.
 */
export async function mirrorTurnCostOutcome(
  turnId: string,
  outcome: TurnOutcome,
  opts: { refundReason?: string; refundAnomaly?: string; nowMs?: number; swept?: boolean } = {},
): Promise<void> {
  if (!turnId || outcome === 'open') return;
  const { adminDb } = await import('@/src/lib/firebase-admin');
  const ref = adminDb.collection('turn_costs').doc(turnId);
  const snap = await ref.get();
  const existing = snap.exists ? (snap.data() as { settledAt?: unknown }) : undefined;
  const patch: Record<string, unknown> = { outcome };
  if (opts.refundReason) patch.refundReason = opts.refundReason;
  if (opts.refundAnomaly) patch.refundAnomaly = opts.refundAnomaly;
  if (opts.swept) patch.swept = true;
  if (typeof existing?.settledAt !== 'string') {
    patch.settledAt = new Date(opts.nowMs ?? Date.now()).toISOString();
  }
  await ref.set(patch, { merge: true });
}

/** للاختبارات: يقرأ الوثيقة كما ستُكتب، بلا كتابة. */
export function peekTurnCost(turnId: string): TurnCostDoc | null {
  const acc = ACTIVE.get(turnId);
  return acc ? toDoc(acc) : null;
}

/** للاختبارات: يفرّغ الحالة بين الاختبارات. */
export function _resetTurnCostForTests(): void {
  for (const acc of ACTIVE.values()) {
    if (acc.rewriteTimer) clearTimeout(acc.rewriteTimer);
  }
  ACTIVE.clear();
  // السياق يُفرَّغ أيضاً، وإلا ورث اختبارٌ سياق الدور الذي فتحه الذي قبله.
  turnContext.enterWith('');
  write = firestoreWriter;
}

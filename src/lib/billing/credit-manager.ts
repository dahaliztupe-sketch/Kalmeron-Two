import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { getPlan, PLANS, type PlanId } from './plans';
import { planTransition } from './plan-transition';
import { refundCeiling, splitCharge } from './wallet-rules';
import { pickPlanId } from '@/src/lib/billing/plan-source';

/**
 * Atomically increments today's usage_daily document for a user.
 *
 * `costUsd` is only ever a real provider number. This used to be fed
 * a made-up exchange rate between credits and dollars, which
 * made the admin cost dashboard disagree with what `turn_costs` says was spent.
 * The wallet charge now records tokens only, and the real cost is written by
 * `recordProviderUsage` from the gateway's own numbers.
 */
/**
 * رقم المحفظة كما هو، أو صفر حين لا يكون رقماً.
 *
 * حقل غائب أو `null` في وثيقة قديمة كان يدخل الجمع مباشرة فيكتب `NaN` في
 * الرصيد: خصم واحد يحوّل المحفظة إلى رقم لا يُقرأ ولا يُقارن، فيمرّ كل خصم بعد
 * ذلك بلا رفض. الصفر هنا ليس رصيداً ممنوحاً، بل إعلان أن الوثيقة لا تحمل رقماً.
 */
function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

async function recordDailyUsage(userId: string, costUsd: number, tokens: number): Promise<void> {
  if (!adminDb?.collection) return;
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const docId = `${userId}_${today}`;
  try {
    await adminDb.collection('usage_daily').doc(docId).set(
      {
        userId,
        date: today,
        costUsd: FieldValue.increment(costUsd),
        tokens: FieldValue.increment(tokens),
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
  } catch (e) {
    // لا يكسر الخصم، لكنه لا يختفي: كتابة ضاعت تعني عدّاداً ناقصاً.
    logger.error({
      msg: 'usage_daily_write_failed',
      userId,
      tokens,
      error: e instanceof Error ? e.message : 'unknown',
    });
  }
}

/**
 * Writes one turn's real provider numbers into `usage_daily`: the tokens and the
 * USD cost the provider itself reported, read from the settled `turn_costs`
 * document. Nothing here is estimated - a turn whose cost the provider did not
 * report increments the token counters and leaves `costUsd` alone, and the
 * document records how many turns were priced so a reader can tell the
 * difference.
 */
export async function recordProviderUsage(
  userId: string,
  usage: { inputTokens?: number; outputTokens?: number; costUsd?: number; priced?: boolean },
): Promise<void> {
  if (!adminDb?.collection) return;
  const today = new Date().toISOString().slice(0, 10);
  const docId = `${userId}_${today}`;
  const inputTokens = Math.max(0, Math.round(usage.inputTokens ?? 0));
  const outputTokens = Math.max(0, Math.round(usage.outputTokens ?? 0));
  const costUsd = usage.priced ? Math.max(0, usage.costUsd ?? 0) : 0;
  try {
    await adminDb.collection('usage_daily').doc(docId).set(
      {
        userId,
        date: today,
        inputTokens: FieldValue.increment(inputTokens),
        outputTokens: FieldValue.increment(outputTokens),
        tokens: FieldValue.increment(inputTokens + outputTokens),
        costUsd: FieldValue.increment(costUsd),
        pricedTurns: FieldValue.increment(usage.priced ? 1 : 0),
        unpricedTurns: FieldValue.increment(usage.priced ? 0 : 1),
        costSource: 'provider',
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
  } catch {
    // Non-critical - swallow silently
  }
}

/** Which buckets a charge drew from, so a refund can reverse it exactly. */
export interface ChargedBreakdown {
  daily: number;
  monthly: number;
  rollover: number;
  unlimited: boolean;
  /**
   * آخر لحظة تجديد للمحفظة حين وقع الخصم (`monthlyResetAt`). الردّ يستعملها
   * ليعرف أنه عبر التصفير الشهري: خصم من فترة سابقة لا يجوز أن يسقط عند سقف
   * الفترة الجديدة، بل يُرحَّل.
   */
  periodResetAt?: number;
}

/**
 * ما تحرّك فعلاً حين طُلب ردّ.
 *
 * السبب: `refundCredits` كانت تُرجع `void`، فلا يعرف المنادي إن تحرّكت المحفظة
 * أم لا: خطة `unlimited`، أو تفصيل كله أصفار، أو محفظة يجب أن توجد ولم توجد.
 * كلها كانت تبدو من الخارج «رُدّ»، والسجل يقول `credits_refunded` في الحالات
 * الثلاث. القيمة المُرجَعة وصفٌ لما حدث، ولا تغيّر من يُردّ له ولا كم.
 *
 * `wallet_missing` ليست «رُدّ صفراً»: وثيقة محفظة يجب أن تكون موجودة وليست،
 * فتُسجَّل كخلل قائم بذاته بدل أن تُقرأ ردّاً ناجحاً.
 */
export type RefundOutcome = 'moved' | 'unlimited' | 'nothing_charged' | 'wallet_missing' | 'already_refunded';

export interface RefundResult {
  outcome: RefundOutcome;
  /** ما تحرّك في المحفظة فعلاً. أصفار حين لم يتحرّك شيء. */
  moved: { daily: number; monthly: number; rollover: number; amount: number };
  /** الخطة كما قرأتها المحفظة. غائبة حين لا محفظة تُقرأ. */
  plan?: string;
}

/**
 * ما رآه الخصم في المحفظة وما كتبه فيها، في سطر واحد.
 *
 * الشكوى التي وُلد منها: خصم يقول `success: true` ورصيد يعود إلى 100 بعد
 * دقيقة. بلا الرقم قبل والرقم بعد، كل تفسير يبقى تخميناً.
 */
export interface WalletDelta {
  beforeMonthly: number | null;
  afterMonthly: number | null;
  beforeRollover: number | null;
  afterRollover: number | null;
  storedPlan: string | null;
  resolvedPlan: PlanId;
  createdNew: boolean;
}

export interface CreditWallet {
  userId: string;
  plan: PlanId;
  dailyBalance: number;
  monthlyBalance: number;
  lifetimeEarned: number;
  lifetimeConsumed: number;
  dailyLimit: number;
  monthlyLimit: number;
  dailyResetAt: Timestamp;
  monthlyResetAt: Timestamp;
  rolledOverCredits: number;
  unlimited: boolean;
  lastUpdated: Timestamp;
}

function buildInitialWallet(userId: string, planId: PlanId): CreditWallet {
  const plan = getPlan(planId);
  const now = Timestamp.now();
  return {
    userId,
    plan: plan.id,
    dailyBalance: plan.dailyCredits,
    monthlyBalance: plan.monthlyCredits,
    lifetimeEarned: plan.dailyCredits + plan.monthlyCredits,
    lifetimeConsumed: 0,
    dailyLimit: plan.dailyCredits,
    monthlyLimit: plan.monthlyCredits,
    dailyResetAt: new Timestamp(now.seconds + 86400, 0),
    monthlyResetAt: new Timestamp(now.seconds + 2592000, 0),
    rolledOverCredits: 0,
    unlimited: plan.unlimited,
    lastUpdated: now,
  };
}

/**
 * Billing infrastructure could not answer, so the plan is unknown.
 *
 * Not the same fact as "this user is on the free plan", and the two used to
 * share one return value: any Firestore error inside `getUserPlanId` fell
 * through to `'free'`. That is a paid wallet read as free, and `consumeCredits`
 * acts on the difference - it compares the plan it resolved with the plan on the
 * wallet and runs a plan transition when they differ, so a transient read blip
 * could refill a paid wallet at the free ceiling or roll credits over as if the
 * user had downgraded.
 *
 * The plan is `'free'` only when the documents were actually read and say so:
 * no wallet, no server-written plan marker, or a plan id that does not exist.
 * Every other outcome is this error, which the routes map to HTTP 503
 * (`billing_unavailable`): no answer rather than a free one.
 */
export class BillingServiceUnavailableError extends Error {
  readonly code = 'billing_unavailable' as const;
  readonly status = 503 as const;

  constructor(message = 'billing_plan_read_failed', options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BillingServiceUnavailableError';
  }
}

export function isBillingServiceUnavailable(
  error: unknown,
): error is BillingServiceUnavailableError {
  return error instanceof BillingServiceUnavailableError;
}

export async function getUserPlanId(userId: string): Promise<PlanId> {
  // `users/{uid}.plan` is client-writable; `user_credits` is not.
  const [walletDoc, userDoc] = await Promise.all([
    adminDb.collection('user_credits').doc(userId).get(),
    adminDb.collection('users').doc(userId).get(),
  ]).catch((e: unknown): never => {
    // Fail closed: an unread plan is not a free plan.
    throw new BillingServiceUnavailableError('billing_plan_read_failed', { cause: e });
  });
  const wallet = walletDoc.data() as { plan?: unknown } | undefined;
  const user = userDoc.data() as Record<string, unknown> | undefined;
  return pickPlanId({
    walletPlan: wallet?.plan,
    userPlan: user?.['plan'],
    hasServerMarker: Boolean(user?.['planUpdatedAt']),
  }).planId;
}

export class CreditManager {
  private userId: string;

  constructor(userId: string) {
    this.userId = userId;
  }

  /**
   * Put back exactly what consumeCredits took.
   *
   * The route charges before the model runs so an empty wallet is refused up
   * front, which means every failure after that point (a model error, the
   * server deadline, or the visitor closing the tab mid-stream) used to cost
   * five credits for nothing. Callers pass the breakdown the charge returned so
   * the refund lands in the same buckets it came from.
   *
   * Idempotency is the caller's job: settle once per request.
   */
  /**
   * @param chargeId هوية الخصم الذي يُردّ (هوية الدور). حين تُمرَّر، صفّ الردّ
   *   يحمل معرّفاً مشتقاً منها: ردّان لنفس الدور - من التسوية، ومن المُكنسة، ومن
   *   زر الإيقاف - يكتبان صفاً واحداً، والثاني يقرأ الأول ولا يحرّك شيئاً.
   */
  async refundCredits(charged: ChargedBreakdown, reason: string, chargeId?: string): Promise<RefundResult> {
    const nothing = { daily: 0, monthly: 0, rollover: 0, amount: 0 };
    if (charged.unlimited) return { outcome: 'unlimited', moved: nothing };
    // دلو سالب أو غير رقمي ليس ردّاً: `rollover: -5` مع `monthly: 10` يجعل
    // المجموع موجباً فيمرّ، ثم يُخصم 5 من الترحيل أثناء ردّ. الردّ لا يخصم أبداً.
    if ([charged.daily, charged.monthly, charged.rollover].some((v) => !Number.isFinite(v) || v < 0)) {
      return { outcome: 'nothing_charged', moved: nothing };
    }
    const amount = charged.daily + charged.monthly + charged.rollover;
    if (amount <= 0) return { outcome: 'nothing_charged', moved: nothing };

    const walletRef = adminDb.collection('user_credits').doc(this.userId);
    // المعرّف مشتق من هوية الخصم لا عشوائي: هذا ما يجعل الردّ الواحد واحداً
    // مهما بلغ عدد المسارات التي تحاوله.
    const ledgerRef = chargeId
      ? adminDb.collection('credit_transactions').doc(`${this.userId}__${chargeId}__refund`)
      : null;
    return adminDb.runTransaction(async (transaction): Promise<RefundResult> => {
      if (ledgerRef) {
        const prior = await transaction.get(ledgerRef);
        if (prior.exists) {
          const data = prior.data() as Record<string, unknown> | undefined;
          return {
            outcome: 'already_refunded',
            moved: {
              daily: finite(data?.dailyRefunded),
              monthly: finite(data?.monthlyRefunded),
              rollover: finite(data?.rolloverRefunded),
              amount: finite(data?.amount),
            },
            ...(typeof data?.plan === 'string' ? { plan: data.plan } : {}),
          };
        }
      }
      const walletDoc = await transaction.get(walletRef);
      const wallet = walletDoc.data() as CreditWallet | undefined;
      // محفظة غائبة ليست ردّاً بصفر: الدور خُصم من محفظة يجب أن تكون هنا.
      if (!wallet) return { outcome: 'wallet_missing', moved: nothing };

      // الردّ لا يتجاوز حدّ الخطة أبداً. التسلسل الذي يفتح الثغرة: خصم قبل
      // التصفير، فشل بعد التصفير، فيقع الردّ في الفترة الجديدة فوق رصيدها
      // الكامل. النتيجة رصيد 101/100 يراه المستخدم، ثم تسوية الليل تقصّه
      // فيرى رصيداً اختفى بلا استهلاك. السقف هنا يمنع الاثنين.
      const walletDaily = finite(wallet.dailyBalance);
      const walletMonthly = finite(wallet.monthlyBalance);
      const walletRollover = finite(wallet.rolledOverCredits);
      const capDaily =
        typeof wallet.dailyLimit === 'number' && wallet.dailyLimit > 0
          ? Math.min(wallet.dailyLimit, walletDaily + charged.daily)
          : walletDaily + charged.daily;
      // السقف من القاعدة الواحدة، ومعه سبب اختلافه عن حدّ الخطة: انظر
      // `refundCeiling` في wallet-rules.ts.
      const capMonthly = refundCeiling(walletMonthly, charged.monthly, wallet.monthlyLimit);

      // ما دخل المحفظة فعلاً بعد سقف الخطة، لا ما طُلب: هذا رقم محاسب.
      const movedDaily = capDaily - walletDaily;
      const movedMonthly = capMonthly - walletMonthly;
      // عبر الردّ تصفيراً شهرياً؟ خصم من فترة سابقة يُردّ الآن في فترة جديدة
      // رصيدها كامل، فيقصّه السقف ويضيع. الجزء الذي منعه السقف يُرحَّل بدل أن
      // يُحرق: نفس الكريدت، دلو آخر، ولا يتجاوز الشهري حدّه.
      const walletPeriod = wallet.monthlyResetAt?.toMillis?.();
      const crossedReset =
        typeof charged.periodResetAt === 'number' &&
        typeof walletPeriod === 'number' &&
        walletPeriod > charged.periodResetAt;
      const refusedMonthly = crossedReset ? Math.max(0, charged.monthly - movedMonthly) : 0;
      const movedRollover = charged.rollover + refusedMonthly;
      const movedAmount = movedDaily + movedMonthly + movedRollover;

      transaction.update(walletRef, {
        dailyBalance: capDaily,
        monthlyBalance: capMonthly,
        rolledOverCredits: walletRollover + movedRollover,
        // The credits were not really consumed, so the lifetime figure stays
        // honest too rather than counting a refunded attempt as usage.
        //
        // الرقم المشتقّ يتحرك بمقدار ما دخل المحفظة فعلاً (`movedAmount`)، لا
        // بمقدار الطلب: حين يقصّ سقف الخطة الردّ، كان هذا ينقص بمقدار لم يُردّ
        // فيصير أقل من الرصيد. الطلب محفوظ في صفّ المعاملة (`requestedAmount`)،
        // فلا يُفقد أثر.
        lifetimeConsumed: Math.max(0, finite(wallet.lifetimeConsumed) - movedAmount),
        lastUpdated: Timestamp.now(),
      });

      const txRef = ledgerRef ?? adminDb.collection('credit_transactions').doc();
      transaction.set(txRef, {
        userId: this.userId,
        type: 'refund',
        // الصفّ يقول ما تحرّك. الطلب يبقى بجانبه في حقول مستقلة، فلا يُفقد أثر.
        amount: movedAmount,
        dailyRefunded: movedDaily,
        monthlyRefunded: movedMonthly,
        rolloverRefunded: movedRollover,
        requestedAmount: amount,
        requestedDaily: charged.daily,
        requestedMonthly: charged.monthly,
        requestedRollover: charged.rollover,
        reason,
        plan: wallet.plan,
        timestamp: Timestamp.now(),
        remainingDaily: capDaily,
        remainingMonthly: capMonthly,
      });
      return {
        outcome: 'moved',
        moved: { daily: movedDaily, monthly: movedMonthly, rollover: movedRollover, amount: movedAmount },
        ...(wallet.plan ? { plan: wallet.plan } : {}),
      };
    });
  }

  async consumeCredits(
    amount: number,
    agentName: string,
    model: string,
    /** Optional actual token count for accurate reporting */
    tokens = 0,
    /**
     * الخطة إن كان القارئ قد قرأها بالفعل. قراءة الخطة لا تعتمد على وثيقة
     * الدور، فالمسار يقرأها مع كتابة الوثيقة لا بعدها، ويُمرّرها هنا بدل
     * قراءتها مرة ثانية في المسار الحرج. لا يغيّر ما يُكتب ولا ترتيبه.
     */
    planIdHint?: PlanId,
    /**
     * هوية الخصم (هوية الدور). حين تُمرَّر، صفّ الخصم يحمل معرّفاً مشتقاً منها:
     * إعادة إرسال الطلب نفسه لا تخصم مرتين، بل تقرأ الصفّ الأول وتردّ ما خُصم.
     */
    chargeId?: string,
  ): Promise<{
    success: boolean;
    message: string;
    /** الخصم كان مكتوباً بالفعل: لا شيء تحرّك الآن. */
    duplicate?: boolean;
    /** What the charge actually took, so a failure can be reversed exactly. */
    charged?: ChargedBreakdown;
    /** متى يتجدّد الرصيد، من `monthlyResetAt` في المحفظة. */
    resetsAt?: string;
    /**
     * ما رآه الخصم فعلاً في الوثيقة وما كتبه فيها. بدونه لا يُفرَّق بين
     * «خُصم وكُتب» و«خُصم على وثيقة ثم أعاد شيء آخر ملأها».
     */
    wallet?: WalletDelta;
  }> {
    // مبلغ غير رقمي أو غير موجب ليس خصماً بصفر: `NaN` يمرّ من كل مقارنة ويكتب
    // `NaN` في الرصيد، والسالب يزيد الرصيد. لا وثيقة تُكتب قبل هذا الفحص.
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, message: 'مبلغ الخصم غير صالح.' };
    }

    const walletRef = adminDb.collection('user_credits').doc(this.userId);
    const userRef = adminDb.collection('users').doc(this.userId);

    const ledgerRef = chargeId
      ? adminDb.collection('credit_transactions').doc(`${this.userId}__${chargeId}__consume`)
      : null;

    const result = await adminDb.runTransaction(async (transaction) => {
      if (ledgerRef) {
        const prior = await transaction.get(ledgerRef);
        if (prior.exists) {
          const data = prior.data() as Record<string, unknown> | undefined;
          const unlimited = data?.unlimited === true;
          return {
            success: true,
            duplicate: true,
            message: 'تم خصم الأرصدة بنجاح',
            charged: {
              daily: finite(data?.dailyConsumed),
              monthly: finite(data?.monthlyConsumed),
              rollover: finite(data?.rolloverConsumed),
              unlimited,
            },
          };
        }
      }
      const walletDoc = await transaction.get(walletRef);
      const wallet = walletDoc.data() as CreditWallet | undefined;

      // الخطة تُقرأ داخل المعاملة لا قبلها. قراءتها خارجها تركت ثغرة حقيقية:
      // خصم يقرأ `pro`، ثم يهبط الاشتراك إلى `free` قبل أن يبدأ، فتقرأ
      // المعاملة محفظة `free` وتظنها تغيير خطة فتعيدها إلى `pro` وتملأ رصيدها.
      // الآن القراءة والكتابة في نفس اللقطة، فالتغيير المتزامن يُفشل المعاملة
      // ويعيد المحاولة بالخطة الجديدة.
      let planId: PlanId;
      if (planIdHint) {
        planId = planIdHint;
      } else {
        let userDoc;
        try {
          userDoc = await transaction.get(userRef);
        } catch (e) {
          // خطة لا تُقرأ ليست خطة مجانية.
          throw new BillingServiceUnavailableError('billing_plan_read_failed', { cause: e });
        }
        const user = userDoc.data() as Record<string, unknown> | undefined;
        planId = pickPlanId({
          walletPlan: wallet?.plan,
          userPlan: user?.['plan'],
          hasServerMarker: Boolean(user?.['planUpdatedAt']),
        }).planId;
      }

      let createdNew = false;
      let workingWallet: CreditWallet;

      if (!wallet) {
        workingWallet = buildInitialWallet(this.userId, planId);
        createdNew = true;
      } else {
        workingWallet = wallet;
        if (workingWallet.plan !== planId) {
          // تغيير خطة حقيقي: الترقية تملأ، والتخفيض يرحّل الفائض بدل حرقه.
          // أما وثيقة لا تحمل `plan` أصلاً فهي فجوة في المخطط لا تغيير خطة:
          // كنا نعيد ملأها إلى الحدّ قبل كل خصم، فلا ينزل الرصيد أبداً ولا
          // يرى المستخدم أنه استهلك. الشاهد: test/wallet-delta.test.ts.
          const storedPlanKnown =
            typeof workingWallet.plan === 'string' && Boolean(PLANS[workingWallet.plan as PlanId]);
          if (storedPlanKnown) {
            const transition = planTransition(planId, workingWallet);
            workingWallet = {
              ...workingWallet,
              plan: planId,
              dailyLimit: transition.dailyLimit,
              monthlyLimit: transition.monthlyLimit,
              unlimited: transition.unlimited,
              dailyBalance: transition.dailyBalance,
              monthlyBalance: transition.monthlyBalance,
              rolledOverCredits: transition.rolledOverCredits,
            };
          } else {
            // وثيقة قديمة بخطة لا نعرفها: لا نعيد الملء إلى الحدّ (هذا كان
            // يخفي الاستهلاك)، لكن لا نتركها فوق حدّ خطتها ولا تبقى بلا حدّ
            // إن كانت الخطة الجديدة محدودة. الفائض يرحّل بدل أن يُحرق، تماماً
            // كما يفعل التخفيض الحقيقي.
            const plan = getPlan(planId);
            const monthlyBefore = Math.max(0, Number.isFinite(workingWallet.monthlyBalance) ? workingWallet.monthlyBalance : 0);
            const ceiling = plan.unlimited ? monthlyBefore : Math.max(0, plan.monthlyCredits);
            const excess = Math.max(0, monthlyBefore - ceiling);
            workingWallet = {
              ...workingWallet,
              plan: plan.id,
              dailyLimit: plan.dailyCredits,
              monthlyLimit: plan.monthlyCredits,
              unlimited: plan.unlimited,
              monthlyBalance: monthlyBefore - excess,
              dailyBalance: plan.unlimited
                ? Math.max(0, Number.isFinite(workingWallet.dailyBalance) ? workingWallet.dailyBalance : 0)
                : Math.min(Math.max(0, Number.isFinite(workingWallet.dailyBalance) ? workingWallet.dailyBalance : 0), plan.dailyCredits),
              rolledOverCredits: Math.max(0, Number.isFinite(workingWallet.rolledOverCredits) ? (workingWallet.rolledOverCredits as number) : 0) + excess,
            };
          }
        }
      }

      // الأرقام تُقرأ من الوثيقة كما هي أو صفراً؛ لا `NaN` يدخل الجمع.
      workingWallet = {
        ...workingWallet,
        dailyBalance: finite(workingWallet.dailyBalance),
        monthlyBalance: finite(workingWallet.monthlyBalance),
        rolledOverCredits: finite(workingWallet.rolledOverCredits),
        lifetimeConsumed: finite(workingWallet.lifetimeConsumed),
      };

      // لحظة تجديد الشهر كما قرأها الخصم: الردّ يقارنها بما في المحفظة حين يردّ.
      const resetMsAtCharge = workingWallet.monthlyResetAt?.toMillis?.();

      if (workingWallet.unlimited) {
        const updatedFields = {
          plan: workingWallet.plan,
          unlimited: true,
          lifetimeConsumed: (workingWallet.lifetimeConsumed || 0) + amount,
          lastUpdated: Timestamp.now(),
        };
        if (createdNew) {
          transaction.set(walletRef, { ...workingWallet, ...updatedFields });
        } else {
          transaction.update(walletRef, updatedFields);
        }
        const txRef = ledgerRef ?? adminDb.collection('credit_transactions').doc();
        transaction.set(txRef, {
          userId: this.userId,
          type: 'consume',
          amount,
          agentName,
          modelUsed: model,
          plan: workingWallet.plan,
          timestamp: Timestamp.now(),
          unlimited: true,
        });
        return {
          success: true,
          message: 'تم خصم الأرصدة بنجاح (خطة غير محدودة)',
          charged: {
            daily: 0,
            monthly: 0,
            rollover: 0,
            unlimited: true,
            ...(resetMsAtCharge !== undefined ? { periodResetAt: resetMsAtCharge } : {}),
          },
        };
      }

      // التوزيع على الدلاء من القاعدة الواحدة: الشهري أولاً لأنه الرقم الذي يراه
      // المستخدم ويقرؤه الرفض، ثم الترحيل. كان هذا الحساب مكتوباً هنا في فرعين.
      // فرق واحد مقصود عن الحساب القديم: دلواً سالباً يُقرأ فارغاً لا رصيداً
      // يخصم من الطلب، وهو ما تفعله `splitCharge`؛ الحالة لا تُنتجها أي كتابة
      // (الخصم لا يتجاوز الرصيد، والتسوية تقصّ عند صفر)، وسجّلها NEEDS_HUMAN
      // البند 29 كسؤال للمالك في 2026-12-09.
      const split = splitCharge(workingWallet, amount);
      const monthlyConsumed = split.monthly;
      const rolloverConsumed = split.rollover;

      if (split.shortfall > 0) {
        // الرصيد المعلن هو ما يمكن إنفاقه فعلاً: الشهري والمرحّل.
        const total = workingWallet.monthlyBalance + workingWallet.rolledOverCredits;
        // تاريخ تجدّد الرصيد من المحفظة نفسها، لا من تقويم منفصل: رسالة الرفض
        // يجب أن تشير إلى اليوم الذي يُعاد فيه الرصيد فعلاً.
        const resetMs = workingWallet.monthlyResetAt ? workingWallet.monthlyResetAt.toMillis() : null;
        return {
          success: false,
          message: `رصيدك غير كافٍ. تحتاج ${amount} رصيدًا، والمتبقي لديك ${total} رصيدًا.`,
          resetsAt: resetMs ? new Date(resetMs).toISOString() : undefined,
          wallet: {
            beforeMonthly: wallet ? wallet.monthlyBalance : null,
            afterMonthly: wallet ? wallet.monthlyBalance : null,
            beforeRollover: wallet ? wallet.rolledOverCredits : null,
            afterRollover: wallet ? wallet.rolledOverCredits : null,
            storedPlan: wallet?.plan ?? null,
            resolvedPlan: planId,
            createdNew,
          },
        };
      }

      const updatedWallet: CreditWallet = {
        ...workingWallet,
        // الدلو اليومي لم يعد يُستهلك: يبقى في الوثيقة كما هو، لا يزيد ولا ينقص.
        dailyBalance: workingWallet.dailyBalance,
        monthlyBalance: workingWallet.monthlyBalance - monthlyConsumed,
        rolledOverCredits: workingWallet.rolledOverCredits - rolloverConsumed,
        lifetimeConsumed: workingWallet.lifetimeConsumed + amount,
        lastUpdated: Timestamp.now(),
      };

      if (createdNew) {
        transaction.set(walletRef, updatedWallet);
      } else {
        transaction.update(walletRef, {
          plan: updatedWallet.plan,
          dailyLimit: updatedWallet.dailyLimit,
          monthlyLimit: updatedWallet.monthlyLimit,
          unlimited: updatedWallet.unlimited,
          dailyBalance: updatedWallet.dailyBalance,
          dailyResetAt: updatedWallet.dailyResetAt,
          monthlyBalance: updatedWallet.monthlyBalance,
          rolledOverCredits: updatedWallet.rolledOverCredits,
          lifetimeConsumed: updatedWallet.lifetimeConsumed,
          lastUpdated: updatedWallet.lastUpdated,
        });
      }

      const txRef = ledgerRef ?? adminDb.collection('credit_transactions').doc();
      transaction.set(txRef, {
        userId: this.userId,
        type: 'consume',
        amount,
        unlimited: false,
        dailyConsumed: 0,
        monthlyConsumed,
        rolloverConsumed,
        agentName,
        modelUsed: model,
        plan: updatedWallet.plan,
        timestamp: Timestamp.now(),
        remainingDaily: updatedWallet.dailyBalance,
        remainingMonthly: updatedWallet.monthlyBalance,
      });

      return {
        success: true,
        message: 'تم خصم الأرصدة بنجاح',
        charged: {
          daily: 0,
          monthly: monthlyConsumed,
          rollover: rolloverConsumed,
          unlimited: false,
          ...(resetMsAtCharge !== undefined ? { periodResetAt: resetMsAtCharge } : {}),
        },
        wallet: {
          beforeMonthly: wallet ? wallet.monthlyBalance : null,
          afterMonthly: updatedWallet.monthlyBalance,
          beforeRollover: wallet ? wallet.rolledOverCredits : null,
          afterRollover: updatedWallet.rolledOverCredits,
          storedPlan: wallet?.plan ?? null,
          resolvedPlan: planId,
          createdNew,
        },
      };
    }).catch((e: unknown): never => {
      // خطة أو محفظة لا تُقرأ، أو معاملة فشلت: الخصم لم يقع، والجواب الصحيح
      // 503 «تعذّر التحقق من رصيدك» لا 500 ولا خصم بصفر.
      if (isBillingServiceUnavailable(e)) throw e;
      throw new BillingServiceUnavailableError('billing_charge_failed', { cause: e });
    });

    // Record the charge outside the transaction (fire-and-forget, non-critical).
    // No dollar figure here: credits are not dollars, and the only honest cost
    // is the one the provider reported for the call (see recordProviderUsage).
    if (result.success && tokens > 0) {
      // بانتظار الكتابة لا `void`: في بيئة الخادم تُقطع الكتابات غير المنتظرة عند
      // إغلاق الردّ فتضيع بصمت. وفشلها لا يكسر الخصم (`recordDailyUsage` تسجّل
      // الخطأ وترجع).
      await recordDailyUsage(this.userId, 0, tokens);
    }

    return result;
  }

  async checkAndNotifyThreshold(): Promise<void> {
    const walletRef = adminDb.collection('user_credits').doc(this.userId);
    const walletDoc = await walletRef.get();
    const wallet = walletDoc.data() as CreditWallet | undefined;
    if (!wallet || wallet.unlimited) return;

    const monthlyUsagePercent =
      wallet.monthlyLimit > 0
        ? ((wallet.monthlyLimit - wallet.monthlyBalance) / wallet.monthlyLimit) * 100
        : 0;
    const dailyUsagePercent =
      wallet.dailyLimit > 0
        ? ((wallet.dailyLimit - wallet.dailyBalance) / wallet.dailyLimit) * 100
        : 0;

    if (monthlyUsagePercent >= 80 && monthlyUsagePercent < 100) {
      await this.sendNotification('monthly_warning', monthlyUsagePercent);
    }
    if (dailyUsagePercent >= 100) {
      await this.sendNotification('daily_cap_reached', dailyUsagePercent);
    }
  }

  private async sendNotification(type: string, percent: number): Promise<void> {
    if (type !== 'monthly_warning' && type !== 'daily_cap_reached') return;
    try {
      const userDoc = await adminDb.collection('users').doc(this.userId).get();
      const email = userDoc.data()?.['email'] as string | undefined;
      if (!email) return;
      // Throttle: only send once per day per warning type
      const throttleKey = `notif_${type}_${new Date().toISOString().slice(0, 10)}`;
      const throttleRef = adminDb.collection('user_notification_throttle').doc(`${this.userId}_${throttleKey}`);
      const throttleSnap = await throttleRef.get();
      if (throttleSnap.exists) return;
      await throttleRef.set({ sentAt: new Date().toISOString() });
      const { sendCreditWarning } = await import('@/src/lib/notifications/email');
      await sendCreditWarning(email, percent);
    } catch {
      // Non-critical — swallow silently
    }
  }
}

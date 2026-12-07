import { adminDb } from '@/src/lib/firebase-admin';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { getPlan, type PlanId } from './plans';
import { pickPlanId } from '@/src/lib/billing/plan-source';
import { rollDailyBucket, dailyDecision, dailyCapMessage } from './daily-cap';

/** Atomically increments today's usage_daily document for a user. */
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
  } catch {
    // Non-critical — swallow silently
  }
}

/** Which buckets a charge drew from, so a refund can reverse it exactly. */
export interface ChargedBreakdown {
  daily: number;
  monthly: number;
  rollover: number;
  unlimited: boolean;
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

async function getUserPlanId(userId: string): Promise<PlanId> {
  try {
    // `users/{uid}.plan` is client-writable; `user_credits` is not.
    const [walletDoc, userDoc] = await Promise.all([
      adminDb.collection('user_credits').doc(userId).get(),
      adminDb.collection('users').doc(userId).get(),
    ]);
    const wallet = walletDoc.data() as { plan?: unknown } | undefined;
    const user = userDoc.data() as Record<string, unknown> | undefined;
    return pickPlanId({
      walletPlan: wallet?.plan,
      userPlan: user?.['plan'],
      hasServerMarker: Boolean(user?.['planUpdatedAt']),
    }).planId;
  } catch {}
  return 'free';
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
  async refundCredits(charged: ChargedBreakdown, reason: string): Promise<void> {
    if (charged.unlimited) return;
    const amount = charged.daily + charged.monthly + charged.rollover;
    if (amount <= 0) return;

    const walletRef = adminDb.collection('user_credits').doc(this.userId);
    await adminDb.runTransaction(async (transaction) => {
      const walletDoc = await transaction.get(walletRef);
      const wallet = walletDoc.data() as CreditWallet | undefined;
      if (!wallet) return;

      // الردّ لا يتجاوز حدّ الخطة أبداً. التسلسل الذي يفتح الثغرة: خصم قبل
      // التصفير، فشل بعد التصفير، فيقع الردّ في الفترة الجديدة فوق رصيدها
      // الكامل. النتيجة رصيد 101/100 يراه المستخدم، ثم تسوية الليل تقصّه
      // فيرى رصيداً اختفى بلا استهلاك. السقف هنا يمنع الاثنين.
      const capDaily =
        typeof wallet.dailyLimit === 'number' && wallet.dailyLimit > 0
          ? Math.min(wallet.dailyLimit, wallet.dailyBalance + charged.daily)
          : wallet.dailyBalance + charged.daily;
      const capMonthly =
        typeof wallet.monthlyLimit === 'number' && wallet.monthlyLimit > 0
          ? Math.min(wallet.monthlyLimit, wallet.monthlyBalance + charged.monthly)
          : wallet.monthlyBalance + charged.monthly;

      transaction.update(walletRef, {
        dailyBalance: capDaily,
        monthlyBalance: capMonthly,
        rolledOverCredits: (wallet.rolledOverCredits || 0) + charged.rollover,
        // The credits were not really consumed, so the lifetime figure stays
        // honest too rather than counting a refunded attempt as usage.
        lifetimeConsumed: Math.max(0, (wallet.lifetimeConsumed || 0) - amount),
        lastUpdated: Timestamp.now(),
      });

      const txRef = adminDb.collection('credit_transactions').doc();
      transaction.set(txRef, {
        userId: this.userId,
        type: 'refund',
        amount,
        dailyRefunded: charged.daily,
        monthlyRefunded: charged.monthly,
        rolloverRefunded: charged.rollover,
        reason,
        plan: wallet.plan,
        timestamp: Timestamp.now(),
        remainingDaily: capDaily,
        remainingMonthly: capMonthly,
      });
    });
  }

  async consumeCredits(
    amount: number,
    agentName: string,
    model: string,
    /** Optional actual token count for accurate reporting */
    tokens = 0,
    /**
     * `enforceDaily` يحوّل الحد اليومي من رقم معروض إلى حد فعلي. يطلبه مسار
     * الرسائل وحده، لأن صفحة الأسعار تعد بالرسائل اليومية لا بالتصدير.
     */
    options: { enforceDaily?: boolean } = {},
  ): Promise<{
    success: boolean;
    message: string;
    /** سبب الرفض حين يكون الحد اليومي، ليرد المسار 429 لا 402. */
    reason?: 'daily_cap';
    /** What the charge actually took, so a failure can be reversed exactly. */
    charged?: ChargedBreakdown;
    /** متى يتجدّد الرصيد، من `monthlyResetAt` في المحفظة. */
    resetsAt?: string;
  }> {
    const walletRef = adminDb.collection('user_credits').doc(this.userId);
    const planId = await getUserPlanId(this.userId);

    const result = await adminDb.runTransaction(async (transaction) => {
      const walletDoc = await transaction.get(walletRef);
      const wallet = walletDoc.data() as CreditWallet | undefined;

      let createdNew = false;
      let workingWallet: CreditWallet;

      if (!wallet) {
        workingWallet = buildInitialWallet(this.userId, planId);
        createdNew = true;
      } else {
        workingWallet = wallet;
        if (workingWallet.plan !== planId) {
          const plan = getPlan(planId);
          workingWallet = {
            ...workingWallet,
            plan: plan.id,
            dailyLimit: plan.dailyCredits,
            monthlyLimit: plan.monthlyCredits,
            unlimited: plan.unlimited,
            dailyBalance: Math.max(workingWallet.dailyBalance, plan.dailyCredits),
            monthlyBalance: Math.max(workingWallet.monthlyBalance, plan.monthlyCredits),
          };
        }
      }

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
        const txRef = adminDb.collection('credit_transactions').doc();
        transaction.set(txRef, {
          userId: this.userId,
          type: 'consume',
          amount,
          agentName,
          modelUsed: model,
          plan: workingWallet.plan,
          timestamp: Timestamp.now(),
        });
        return {
          success: true,
          message: 'تم خصم الأرصدة بنجاح (خطة غير محدودة)',
          charged: { daily: 0, monthly: 0, rollover: 0, unlimited: true },
        };
      }

      // الدلو اليومي: نُدوّره أولاً إن مرّ وقته، ثم نقرر. بهذا لا يحبس حدٌّ
      // يومي مستخدماً لأن cron التصفير تأخّر.
      const bucket = rollDailyBucket(
        {
          dailyBalance: workingWallet.dailyBalance,
          dailyLimit: workingWallet.dailyLimit,
          dailyResetAtMs: workingWallet.dailyResetAt ? workingWallet.dailyResetAt.toMillis() : null,
          unlimited: workingWallet.unlimited,
        },
        Date.now(),
      );
      if (bucket.rolled) {
        workingWallet = {
          ...workingWallet,
          dailyBalance: bucket.dailyBalance,
          dailyResetAt: Timestamp.fromMillis(bucket.dailyResetAtMs as number),
        };
      }
      const daily = dailyDecision({
        enforce: Boolean(options.enforceDaily),
        unlimited: workingWallet.unlimited,
        remaining: workingWallet.dailyBalance,
        limit: workingWallet.dailyLimit,
        amount,
      });
      if (!daily.allowed) {
        if (createdNew) {
          transaction.set(walletRef, workingWallet);
        } else {
          transaction.update(walletRef, {
            dailyBalance: workingWallet.dailyBalance,
            dailyResetAt: workingWallet.dailyResetAt,
            lastUpdated: Timestamp.now(),
          });
        }
        const resetMs = workingWallet.monthlyResetAt ? workingWallet.monthlyResetAt.toMillis() : null;
        return {
          success: false,
          reason: 'daily_cap' as const,
          message: dailyCapMessage(workingWallet.dailyLimit),
          // الدلو اليومي مساوٍ للحدّ الشهري في كل الخطط، فالرفض هنا هو نفاد
          // المحفظة؛ تاريخ التجدّد يُقرأ من المحفظة لا من تقويم آخر.
          resetsAt: resetMs ? new Date(resetMs).toISOString() : undefined,
        };
      }

      let remaining = amount;
      let dailyConsumed = 0;
      let monthlyConsumed = 0;
      let rolloverConsumed = 0;

      if (workingWallet.dailyBalance >= remaining) {
        dailyConsumed = remaining;
        remaining = 0;
      } else {
        dailyConsumed = workingWallet.dailyBalance;
        remaining -= workingWallet.dailyBalance;
      }

      if (remaining > 0 && workingWallet.monthlyBalance >= remaining) {
        monthlyConsumed = remaining;
        remaining = 0;
      } else if (remaining > 0) {
        monthlyConsumed = workingWallet.monthlyBalance;
        remaining -= workingWallet.monthlyBalance;
      }

      if (remaining > 0 && workingWallet.rolledOverCredits >= remaining) {
        rolloverConsumed = remaining;
        remaining = 0;
      } else if (remaining > 0) {
        rolloverConsumed = workingWallet.rolledOverCredits;
        remaining -= workingWallet.rolledOverCredits;
      }

      if (remaining > 0) {
        const total =
          workingWallet.dailyBalance +
          workingWallet.monthlyBalance +
          workingWallet.rolledOverCredits;
        // تاريخ تجدّد الرصيد من المحفظة نفسها، لا من تقويم منفصل: رسالة الرفض
        // يجب أن تشير إلى اليوم الذي يُعاد فيه الرصيد فعلاً.
        const resetMs = workingWallet.monthlyResetAt ? workingWallet.monthlyResetAt.toMillis() : null;
        return {
          success: false,
          message: `رصيدك غير كافٍ. تحتاج ${amount} رصيدًا، والمتبقي لديك ${total} رصيدًا.`,
          resetsAt: resetMs ? new Date(resetMs).toISOString() : undefined,
        };
      }

      const updatedWallet: CreditWallet = {
        ...workingWallet,
        dailyBalance: workingWallet.dailyBalance - dailyConsumed,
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

      const txRef = adminDb.collection('credit_transactions').doc();
      transaction.set(txRef, {
        userId: this.userId,
        type: 'consume',
        amount,
        dailyConsumed,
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
          daily: dailyConsumed,
          monthly: monthlyConsumed,
          rollover: rolloverConsumed,
          unlimited: false,
        },
      };
    });

    // Record daily usage outside the transaction (fire-and-forget, non-critical)
    if (result.success) {
      // 1 credit ≈ $0.001 USD — rough estimate for chart display
      void recordDailyUsage(this.userId, +(amount * 0.001).toFixed(4), tokens);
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

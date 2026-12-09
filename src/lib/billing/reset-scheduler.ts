import { adminDb } from '@/src/lib/firebase-admin';
import { Timestamp } from 'firebase-admin/firestore';
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { nextPeriod } from '@/src/lib/billing/wallet-rules';
import { logger } from '@/src/lib/logger';

// الدلو اليومي أُزيل من مسار الخصم (قرار 2026-12-07): لا شيء يعيد ملأه، فلا
// شيء يعيد ملأه هنا. الحقول تبقى في الوثائق القديمة كما هي، لا تُكتب.

export interface ResetResult {
  usersReset: number;
}

export async function resetMonthlyCredits(): Promise<ResetResult> {
  const now = Timestamp.now();
  const wallets = await adminDb
    .collection('user_credits')
    .where('monthlyResetAt', '<=', now)
    .get();

  const batch = adminDb.batch();
  let skipped = 0;
  wallets.forEach((doc: QueryDocumentSnapshot) => {
    const wallet = doc.data();
    // قرار 2026-12-09 (صاحب المنتج): محفظة بلا حدّ شهري تُترك كما هي، وتُسجَّل،
    // وتكمل بقيّة الحزمة. كتابة صفر تمحو رصيداً لا نفسّره، والفشل السابق كان
    // يُسقط المحافظ السليمة معها لأن `undefined` في الحزمة يرفض الـ commit
    // كلَّه. المحفظة المتخطّاة لا تخسر شيئاً، وتظهر في السجل وفي تدقيق السجل.
    if (typeof wallet['monthlyLimit'] !== 'number' || !Number.isFinite(wallet['monthlyLimit'])) {
      skipped += 1;
      logger.warn({ msg: 'monthly_reset_skipped_no_limit', walletId: doc.id });
      return;
    }

    // القواعد الثلاث في مكان واحد: الشهري يعود إلى الحدّ، وغير المستهلك يضاف
    // إلى الترحيل بسقف على الإضافة وحدها (لا يقتطع رصيداً مدفوعاً)، والتاريخ
    // بعد شهر. انظر src/lib/billing/wallet-rules.ts.
    const next = nextPeriod(wallet, now.seconds);

    batch.update(doc.ref, {
      monthlyBalance: next.monthlyBalance,
      rolledOverCredits: next.rolledOverCredits,
      monthlyResetAt: new Timestamp(next.resetAtSeconds, 0),
      lastUpdated: now,
    });
  });
  await batch.commit();
  return { usersReset: wallets.size - skipped };
}

import { adminDb } from '@/src/lib/firebase-admin';
import { Timestamp } from 'firebase-admin/firestore';
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { nextRollover } from '@/src/lib/billing/rollover';

export interface ResetResult {
  usersReset: number;
}

export async function resetDailyCredits(): Promise<ResetResult> {
  const now = Timestamp.now();
  const wallets = await adminDb
    .collection('user_credits')
    .where('dailyResetAt', '<=', now)
    .get();

  const batch = adminDb.batch();
  wallets.forEach((doc: QueryDocumentSnapshot) => {
    const wallet = doc.data();
    batch.update(doc.ref, {
      dailyBalance: wallet['dailyLimit'],
      dailyResetAt: new Timestamp(now.seconds + 86400, 0),
      lastUpdated: now,
    });
  });
  await batch.commit();
  return { usersReset: wallets.size };
}

export async function resetMonthlyCredits(): Promise<ResetResult> {
  const now = Timestamp.now();
  const wallets = await adminDb
    .collection('user_credits')
    .where('monthlyResetAt', '<=', now)
    .get();

  const batch = adminDb.batch();
  wallets.forEach((doc: QueryDocumentSnapshot) => {
    const wallet = doc.data();
    // السقف يحكم الإضافة الشهرية وحدها: لا يقتطع رصيداً موجوداً، وإلا محا
    // الفائض المدفوع الذي انتقل إلى الترحيل عند التخفيض. انظر rollover.ts.
    const newRollover = nextRollover({
      rolledOverCredits: wallet['rolledOverCredits'] as number,
      unusedMonthly: (wallet['monthlyBalance'] as number) || 0,
      monthlyLimit: wallet['monthlyLimit'] as number,
    });

    batch.update(doc.ref, {
      monthlyBalance: wallet['monthlyLimit'],
      rolledOverCredits: newRollover,
      monthlyResetAt: new Timestamp(now.seconds + 2592000, 0),
      lastUpdated: now,
    });
  });
  await batch.commit();
  return { usersReset: wallets.size };
}

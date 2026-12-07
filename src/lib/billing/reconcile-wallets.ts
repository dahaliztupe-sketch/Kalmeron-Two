/**
 * تسوية محافظ `user_credits` على السلم، داخل المهمة اليومية نفسها.
 *
 * لماذا هنا وليس بسكربت: التسوية تحتاج بيانات اعتماد إدارية، ولا يجوز أن تكون
 * خطوة يدوية ينتظرها أحد. المهمة اليومية تعمل أصلاً بمفتاح الخادم، فتُشغّلها
 * كل ليلة. تكرارها لا يغيّر شيئاً: القاعدة نفسها تُنتج نفس الحالة، والعدد
 * `changed` يعود صفراً بعد المرة الأولى (مُختبَر في test/reconcile-wallet.test.ts).
 *
 * لا تمنح شيئاً: تُنزل الرصيد المخزَّن إلى حدّ الخطة ولا ترفعه، ولا تلمس محفظة
 * بلا حد.
 */
import { adminDb } from '@/src/lib/firebase-admin';
import { reconcileWallet, type WalletShape } from '@/src/lib/billing/reconcile';
import type { PlanId } from '@/src/lib/billing/plans';
import { logger } from '@/src/lib/logger';
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';

export interface ReconcileSummary {
  scanned: number;
  changed: number;
  clamped: number;
  written: number;
  pages: number;
}

export async function reconcileStaleWallets(
  opts: { pageSize?: number; maxPages?: number } = {},
): Promise<ReconcileSummary> {
  const pageSize = opts.pageSize ?? 200;
  const maxPages = opts.maxPages ?? 25;
  const summary: ReconcileSummary = { scanned: 0, changed: 0, clamped: 0, written: 0, pages: 0 };
  let last: QueryDocumentSnapshot | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    let q = adminDb.collection('user_credits').orderBy('__name__').limit(pageSize);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (snap.empty) break;

    const batch = adminDb.batch();
    let inBatch = 0;
    for (const doc of snap.docs) {
      summary.scanned += 1;
      last = doc;
      const wallet = (doc.data() ?? {}) as WalletShape;
      const planId = (typeof wallet.plan === 'string' ? wallet.plan : 'free') as PlanId;
      const result = reconcileWallet(planId, wallet);
      if (!result.changed) continue;
      summary.changed += 1;
      if ((wallet.monthlyBalance ?? 0) > result.after.monthlyBalance) summary.clamped += 1;
      batch.set(doc.ref, result.after, { merge: true });
      inBatch += 1;
    }
    if (inBatch > 0) await batch.commit();
    summary.written += inBatch;
    summary.pages += 1;
    if (snap.size < pageSize) break;
  }

  logger.info({ event: 'wallet_reconcile', ...summary });
  return summary;
}

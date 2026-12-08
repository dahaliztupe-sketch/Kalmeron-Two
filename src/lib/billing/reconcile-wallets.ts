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
 *
 * 2026-12-07، بعد سطر السجل الذي كشف الرقم الحقيقي: محفظة على سلم قديم تحمل
 * 2,872 بحدّ 3,000، والعرض يقصّها إلى 100 فيرى المستخدم «100 من 100» ثابتة
 * أبداً. القصّ هنا كان سيكتب 100 مكان 2,872 في الليلة نفسها، بلا قرار من أحد.
 * لذلك صار القصّ كتابةً اختيارية: `dryRun` (الافتراضي في المهمة الليلية حتى
 * يُقرَّر الترحيل) يقرأ ويُبلّغ ولا يكتب.
 */
import { adminDb } from '@/src/lib/firebase-admin';
import { reconcileWallet, type WalletShape } from '@/src/lib/billing/reconcile';
import { PLANS, type PlanId } from '@/src/lib/billing/plans';
import { logger } from '@/src/lib/logger';
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';

export interface LegacyWalletSample {
  plan: PlanId;
  storedLimit: number | null;
  storedMonthly: number | null;
  /** ما ستحوّله إليه إعادة التحجيم النسبية، لو قُرِّرت. */
  rescaledMonthly: number | null;
  /** الرقم الذي يعرضه السطح اليوم (مقصوصاً عند حدّ الخطة). */
  shownMonthly: number;
}

export interface LegacyReport {
  /** محافظ حدّها المخزَّن ليس حدّاً لأي خطة حالية. */
  wallets: number;
  /** مجموع ما تحمله تلك المحافظ من أرصدة. */
  credits: number;
  /** منها ما استُهلك منه شيء فعلاً (`lifetimeConsumed` > 0). */
  activeWallets: number;
  /** عيّنة صغيرة: أول خمس محافظ، بالأرقام قبل وبعد. */
  sample: LegacyWalletSample[];
}

export interface ReconcileSummary {
  scanned: number;
  changed: number;
  clamped: number;
  written: number;
  wouldWrite: number;
  /** محافظ أُعيد تحجيمها نسبياً (وضع الترحيل وحده). */
  migrated: number;
  dryRun: boolean;
  pages: number;
  legacy: LegacyReport;
}

const LADDER: PlanId[] = ['free', 'starter', 'pro', 'founder'];

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** هل هذا الحدّ حدّ خطة موجودة اليوم؟ */
function isCurrentLimit(limit: number): boolean {
  return LADDER.some((id) => PLANS[id]?.monthlyCredits === limit);
}

/**
 * إعادة تحجيم نسبية: تحفظ نسبة ما بقي من الحدّ بدل عدده المطلق.
 * 2,861 من 3,000 تصبح 96 من 100. لا تُكتب هنا؛ الحساب وحده، حتى يُقرَّر.
 *
 * التقريب هنا للأعلى **بقرار**، لا سهواً (2026-12-08): صاحب المنتج وافق على
 * «96 من 100» والرصيد 2,865، ثم تحرّك الرصيد إلى 2,861 باستخدامه هو. التقريب
 * للأعلى يُبقي النتيجة 96 كما وافق، والتقريب للأقرب كان سيعطيها 95 فيغيّر
 * ما اتُّفق عليه بلا قرار من أحد. لا تُعِدها إلى Math.round: الفرق لصالح
 * المستخدم، وجزء من رصيد واحد لا يستحق أن ينقض اتفاقاً.
 */
export function rescaleMonthly(stored: number, storedLimit: number, newLimit: number): number | null {
  if (!Number.isFinite(stored) || !Number.isFinite(storedLimit) || storedLimit <= 0) return null;
  if (!Number.isFinite(newLimit) || newLimit <= 0) return null;
  return Math.max(0, Math.min(newLimit, Math.ceil((stored / storedLimit) * newLimit)));
}

export async function reconcileStaleWallets(
  opts: { pageSize?: number; maxPages?: number; dryRun?: boolean; migrate?: boolean } = {},
): Promise<ReconcileSummary> {
  const pageSize = opts.pageSize ?? 200;
  const maxPages = opts.maxPages ?? 25;
  const dryRun = opts.dryRun === true;
  const migrate = opts.migrate === true;
  const summary: ReconcileSummary = {
    scanned: 0,
    changed: 0,
    clamped: 0,
    written: 0,
    wouldWrite: 0,
    migrated: 0,
    dryRun,
    pages: 0,
    legacy: { wallets: 0, credits: 0, activeWallets: 0, sample: [] },
  };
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

      const storedLimit = num(wallet.monthlyLimit);
      const storedMonthly = num(wallet.monthlyBalance);
      if (!wallet.unlimited && storedMonthly > 0 && !isCurrentLimit(storedLimit)) {
        summary.legacy.wallets += 1;
        summary.legacy.credits += storedMonthly;
        if (num((wallet as { lifetimeConsumed?: number }).lifetimeConsumed) > 0) {
          summary.legacy.activeWallets += 1;
        }
        if (summary.legacy.sample.length < 5) {
          summary.legacy.sample.push({
            plan: planId,
            storedLimit,
            storedMonthly,
            rescaledMonthly: rescaleMonthly(storedMonthly, storedLimit, result.after.monthlyLimit),
            shownMonthly: result.after.monthlyBalance,
          });
        }
      }

      // وضع الترحيل: يحفظ النسبة بدل العدد. لا يعمل إلا بطلب صريح، والافتراضي
      // هو التجفيف: لا قرار على أرصدة الناس من داخل مهمة ليلية.
      const isLegacy = !wallet.unlimited && storedMonthly > 0 && !isCurrentLimit(storedLimit);
      if (isLegacy && migrate) {
        const rescaled = rescaleMonthly(storedMonthly, storedLimit, result.after.monthlyLimit);
        if (rescaled !== null) {
          if (dryRun) {
            summary.wouldWrite += 1;
          } else {
            batch.set(
              doc.ref,
              {
                monthlyLimit: result.after.monthlyLimit,
                monthlyBalance: rescaled,
                dailyLimit: result.after.dailyLimit,
                dailyBalance: Math.min(num(wallet.dailyBalance), result.after.dailyLimit),
              },
              { merge: true },
            );
            inBatch += 1;
            summary.written += 1;
            summary.migrated += 1;
          }
          logger.info({
            event: 'wallet_legacy_migrate',
            userId: doc.id,
            plan: planId,
            storedLimit,
            storedMonthly,
            rescaledMonthly: rescaled,
            dryRun,
          });
          continue;
        }
      }

      if (!result.changed) continue;
      summary.changed += 1;
      if (storedMonthly > result.after.monthlyBalance) summary.clamped += 1;
      if (dryRun) {
        summary.wouldWrite += 1;
        // أثر لكل محفظة: «تجربة بلا أثر» لا تُفرَّق عن «تشغيل لم يجد شيئاً».
        if (summary.wouldWrite <= 200) {
          logger.info({
            event: 'wallet_reconcile_would_write',
            userId: doc.id,
            plan: planId,
            storedLimit,
            storedMonthly,
            wouldSetMonthly: result.after.monthlyBalance,
            rescaledMonthly: rescaleMonthly(storedMonthly, storedLimit, result.after.monthlyLimit),
          });
        }
        continue;
      }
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

/**
 * The same counts as `reconcileStaleWallets`, with no way to write.
 *
 * The nightly job can clamp every wallet it touches, so anything that only wants
 * to show what it *would* do must not go through it: one caller forgetting
 * `dryRun: true` is every user's balance. This twin has no batch, no commit and
 * no migrate path at all - the safety is structural, not a flag that has to be
 * passed correctly. It logs nothing either, so a page that refreshes does not
 * fill the runtime log with reconcile lines that look like the nightly run.
 */
export async function summarizeStaleWallets(
  opts: { pageSize?: number; maxPages?: number } = {},
): Promise<ReconcileSummary> {
  const pageSize = opts.pageSize ?? 200;
  const maxPages = opts.maxPages ?? 25;
  const summary: ReconcileSummary = {
    scanned: 0,
    changed: 0,
    clamped: 0,
    written: 0,
    wouldWrite: 0,
    migrated: 0,
    dryRun: true,
    pages: 0,
    legacy: { wallets: 0, credits: 0, activeWallets: 0, sample: [] },
  };
  let last: QueryDocumentSnapshot | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    let q = adminDb.collection('user_credits').orderBy('__name__').limit(pageSize);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (snap.empty) break;

    for (const doc of snap.docs) {
      summary.scanned += 1;
      last = doc;
      const wallet = (doc.data() ?? {}) as WalletShape;
      const planId = (typeof wallet.plan === 'string' ? wallet.plan : 'free') as PlanId;
      const result = reconcileWallet(planId, wallet);

      const storedLimit = num(wallet.monthlyLimit);
      const storedMonthly = num(wallet.monthlyBalance);
      if (!wallet.unlimited && storedMonthly > 0 && !isCurrentLimit(storedLimit)) {
        summary.legacy.wallets += 1;
        summary.legacy.credits += storedMonthly;
        if (num((wallet as { lifetimeConsumed?: number }).lifetimeConsumed) > 0) {
          summary.legacy.activeWallets += 1;
        }
        if (summary.legacy.sample.length < 5) {
          summary.legacy.sample.push({
            plan: planId,
            storedLimit,
            storedMonthly,
            rescaledMonthly: rescaleMonthly(storedMonthly, storedLimit, result.after.monthlyLimit),
            shownMonthly: result.after.monthlyBalance,
          });
        }
      }

      if (!result.changed) continue;
      summary.changed += 1;
      if (storedMonthly > result.after.monthlyBalance) summary.clamped += 1;
      summary.wouldWrite += 1;
    }

    summary.pages += 1;
    if (snap.size < pageSize) break;
  }

  return summary;
}

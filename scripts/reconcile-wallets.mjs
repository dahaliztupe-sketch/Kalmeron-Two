#!/usr/bin/env node
/**
 * تسوية محافظ `user_credits` على السلم الحالي.
 *
 * القاعدة (نسخة من src/lib/billing/reconcile.ts، وهي المُختبَرة في
 * test/reconcile-wallet.test.ts): الحد من الإعداد وحده، والرصيد المخزَّن يُقصّ
 * عند الحد ولا يُرفَع إليه. لا تمنح شيئاً.
 *
 * التشغيل:
 *   node scripts/reconcile-wallets.mjs            # معاينة فقط، لا كتابة
 *   node scripts/reconcile-wallets.mjs --apply    # كتابة فعلية
 *
 * يحتاج بيانات اعتماد Firebase Admin في البيئة (FIREBASE_SERVICE_ACCOUNT أو
 * GOOGLE_APPLICATION_CREDENTIALS). تكرار التشغيل لا يغيّر شيئاً بعد المرة
 * الأولى: الحالة الناتجة تُعيد نفسها.
 */
import { initializeApp, applicationDefault, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync } from 'node:fs';

const APPLY = process.argv.includes('--apply');

// السلم المعلن — نفس أرقام PLANS في src/lib/billing/plans.ts.
const PLANS = {
  free: { monthlyCredits: 100, dailyCredits: 100 },
  starter: { monthlyCredits: 246, dailyCredits: 246 },
  pro: { monthlyCredits: 493, dailyCredits: 493 },
  founder: { monthlyCredits: 1235, dailyCredits: 1235 },
  enterprise: { monthlyCredits: 0, dailyCredits: 0 },
};

function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
function clamp(v, max) {
  return Math.min(Math.max(0, Math.round(v)), max);
}

function reconcile(planId, wallet) {
  const plan = PLANS[planId] ?? PLANS.free;
  const monthlyLimit = plan.monthlyCredits;
  const dailyLimit = plan.dailyCredits;
  const after = {
    monthlyLimit,
    monthlyBalance: clamp(num(wallet.monthlyBalance), monthlyLimit),
    dailyLimit,
    dailyBalance: clamp(num(wallet.dailyBalance), dailyLimit),
    rolledOverCredits: clamp(num(wallet.rolledOverCredits), monthlyLimit),
  };
  const changed =
    num(wallet.monthlyLimit) !== after.monthlyLimit ||
    num(wallet.monthlyBalance) !== after.monthlyBalance ||
    num(wallet.dailyLimit) !== after.dailyLimit ||
    num(wallet.dailyBalance) !== after.dailyBalance ||
    num(wallet.rolledOverCredits) !== after.rolledOverCredits;
  return { changed, after };
}

function init() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    const creds = JSON.parse(raw.startsWith('{') ? raw : readFileSync(raw, 'utf8'));
    initializeApp({ credential: cert(creds) });
  } else {
    initializeApp({ credential: applicationDefault() });
  }
  return getFirestore();
}

async function main() {
  const db = init();
  let scanned = 0;
  let changed = 0;
  let clamped = 0;
  let written = 0;
  let last = null;
  for (;;) {
    let q = db.collection('user_credits').orderBy('__name__').limit(200);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (snap.empty) break;
    let batch = db.batch();
    let inBatch = 0;
    for (const doc of snap.docs) {
      scanned += 1;
      last = doc;
      const wallet = doc.data() ?? {};
      const planId = typeof wallet.plan === 'string' ? wallet.plan : 'free';
      const { changed: isChanged, after } = reconcile(planId, wallet);
      if (!isChanged) continue;
      changed += 1;
      if (num(wallet.monthlyBalance) > after.monthlyBalance) clamped += 1;
      if (APPLY) {
        batch.set(doc.ref, after, { merge: true });
        inBatch += 1;
        written += 1;
      }
    }
    if (APPLY && inBatch > 0) await batch.commit();
    if (snap.size < 200) break;
  }
  console.log(
    JSON.stringify(
      { applied: APPLY, scanned, changed, clamped, written },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('reconcile failed:', err?.message ?? err);
  process.exit(1);
});

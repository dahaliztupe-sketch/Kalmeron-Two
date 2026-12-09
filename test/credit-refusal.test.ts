import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { creditRefusalBody, remainingSpendable } from '@/src/lib/billing/refusal';

/**
 * رفض واحد للسبب الواحد.
 *
 * كان يُبنى في ثلاثة مسارات: /api/chat و/api/council متطابقان، و/api/chat/stream
 * ينقصه سطر التجدّد والاقتراح. ولا واحد منها أرسل `remainingBalance`، وصفحة
 * المحادثة تقرأه، فظهر شعار «نفد رصيدك» بلا رقم أبداً.
 */
const WALLET = { beforeMonthly: 0, beforeRollover: 0 };

describe('creditRefusalBody', () => {
  it('يحمل الرقم الذي تستطيع المحفظة إنفاقه: الشهري ثم المرحّل', () => {
    const body = creditRefusalBody({
      message: 'رصيدك غير كافٍ.',
      resetsAt: '2027-01-08T00:00:00.000Z',
      wallet: { beforeMonthly: 0, beforeRollover: 4_900 },
    });
    expect(body.remainingBalance).toBe(4_900);
  });

  it('يضيف سطر التجدّد مرة واحدة، بتاريخ المحفظة', () => {
    const body = creditRefusalBody({
      message: 'رصيدك غير كافٍ. تحتاج 1 رصيدًا، والمتبقي لديك 0 رصيدًا.',
      resetsAt: '2027-01-08T00:00:00.000Z',
      wallet: WALLET,
    });
    expect(body.message).toContain('يتجدّد رصيدك في 2027-01-08.');
    expect(body.message.match(/يتجدّد رصيدك/g)).toHaveLength(1);
    expect(body.resetsAt).toBe('2027-01-08T00:00:00.000Z');
  });

  it('لا يكرر سطر التجدّد إن كانت الرسالة تحمله', () => {
    const body = creditRefusalBody({
      message: 'رصيدك غير كافٍ. يتجدّد رصيدك في 2027-01-08.',
      resetsAt: '2027-01-08T00:00:00.000Z',
      wallet: WALLET,
    });
    expect(body.message.match(/يتجدّد رصيدك/g)).toHaveLength(1);
  });

  it('بلا تاريخ تجدّد لا يخترع تاريخاً، ويبقى الاقتراح', () => {
    const body = creditRefusalBody({ message: 'رصيدك غير كافٍ.', wallet: WALLET });
    expect(body.message).toBe('رصيدك غير كافٍ.');
    expect(body.resetsAt).toBeUndefined();
    expect(body.suggestion.length).toBeGreaterThan(0);
    expect(body.code).toBe('credits_exhausted');
  });

  it('محفظة مجهولة: لا رقم مخترع', () => {
    expect(remainingSpendable(null)).toBeUndefined();
    expect(remainingSpendable({})).toBeUndefined();
    const body = creditRefusalBody({ message: 'رصيدك غير كافٍ.' });
    expect(body.remainingBalance).toBeUndefined();
  });
});

describe('المسارات الثلاثة تستخدم الجسم الواحد', () => {
  const routes = [
    'app/api/chat/route.ts',
    'app/api/council/route.ts',
    'app/api/chat/stream/route.ts',
  ];

  it.each(routes)('%s يبني الرفض عبر creditRefusalBody', (file) => {
    const src = readFileSync(file, 'utf8');
    expect(src).toContain('creditRefusalBody(');
    // لا جسم يدوي ثانٍ: كان هذا سبب اختلاف المسارات.
    expect(src).not.toContain("error: 'Insufficient credits'");
  });
});

describe('نص الشعار لا يعد بحدّ يومي', () => {
  it('لا يقول «اليومي» في الشعار', () => {
    const src = readFileSync('components/billing/CreditExhaustedBanner.tsx', 'utf8');
    expect(src).toContain('serverMessage');
    expect(src).not.toContain('نفد رصيدك اليومي');
    expect(src).not.toContain('حد استخدامك اليومي');
  });
});

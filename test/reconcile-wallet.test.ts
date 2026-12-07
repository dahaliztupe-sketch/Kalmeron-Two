/**
 * تسوية المحفظة: تقصّ ولا تمنح، وتكرارها لا يغيّر شيئاً.
 */
import { describe, it, expect } from 'vitest';
import { PLANS } from '@/src/lib/billing/plans';
import { reconcileWallet } from '@/src/lib/billing/reconcile';

const STALE = { monthlyLimit: 3000, monthlyBalance: 2875, dailyLimit: 200, dailyBalance: 200, rolledOverCredits: 0 };

describe('تسوية المحفظة على السلم', () => {
  it('محفظة 3,000 تُقصّ إلى 100', () => {
    const r = reconcileWallet('free', STALE);
    expect(r.changed).toBe(true);
    expect(r.after.monthlyLimit).toBe(PLANS.free.monthlyCredits);
    expect(r.after.monthlyBalance).toBe(PLANS.free.monthlyCredits);
  });

  it('الحد لا يتغيّر أبداً عن الإعداد', () => {
    for (const id of ['free', 'starter', 'pro', 'founder'] as const) {
      expect(reconcileWallet(id, STALE).after.monthlyLimit).toBe(PLANS[id].monthlyCredits);
    }
  });

  it('لا تمنح: رصيد أعلى من الحد ينزل إلى الحد', () => {
    const r = reconcileWallet('starter', { monthlyBalance: 9_000, rolledOverCredits: 9_000 });
    expect(r.after.monthlyBalance).toBe(PLANS.starter.monthlyCredits);
    // القاعدة تغيّرت في 2026-12-07: الترحيل يحمل الفائض المدفوع عند التخفيض،
    // فقصّه عند حدّ الخطة كان سيمحوه في الليلة التالية. يُترك كما هو.
    expect(r.after.rolledOverCredits).toBe(9_000);
  });

  it('التشغيل الثاني لا يغيّر شيئاً', () => {
    const first = reconcileWallet('free', STALE);
    const second = reconcileWallet('free', { ...STALE, ...first.after });
    expect(second.changed).toBe(false);
  });

  it('محفظة سليمة لا تُلمس', () => {
    const r = reconcileWallet('free', { monthlyLimit: 100, monthlyBalance: 41, dailyLimit: 100, dailyBalance: 100 });
    expect(r.changed).toBe(false);
  });
});

describe('ما لا يُلمس', () => {
  it('محفظة بلا حد (مؤسسات) لا تُصفَّر', () => {
    const w = { unlimited: true, monthlyBalance: 50_000, monthlyLimit: 50_000 };
    const r = reconcileWallet('enterprise', w);
    expect(r.changed).toBe(false);
    expect(r.after.monthlyBalance).toBe(50_000);
  });

  it('خطة بلا سلم رقمي لا تُلمس', () => {
    const r = reconcileWallet('enterprise' as never, { monthlyBalance: 5, monthlyLimit: 5 });
    expect(r.changed).toBe(false);
    expect(r.after.monthlyLimit).toBe(5);
  });
});
